import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import { OpenAiProvider } from './openai.provider';
import { ProviderRegistry } from './provider-registry';

@Module({
  providers: [
    {
      provide: OpenAI,
      inject: [ConfigService],
      useFactory: (config: ConfigService): OpenAI | null => {
        const apiKey = config.get<string>('OPENAI_API_KEY');
        if (!apiKey) {
          return null;
        }

        return new OpenAI({
          apiKey,
          baseURL: config.get<string>('OPENAI_BASE_URL'),
          timeout: config.getOrThrow<number>('PROVIDER_TIMEOUT_MS'),
          maxRetries: 0,
        });
      },
    },
    OpenAiProvider,
    ProviderRegistry,
  ],
  exports: [ProviderRegistry],
})
export class ProvidersModule {}
