import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { AnthropicProvider } from './anthropic.provider';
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
    {
      provide: Anthropic,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Anthropic | null => {
        const apiKey = config.get<string>('ANTHROPIC_API_KEY');
        if (!apiKey) {
          return null;
        }

        return new Anthropic({
          apiKey,
          baseURL: config.get<string>('ANTHROPIC_BASE_URL'),
          timeout: config.getOrThrow<number>('PROVIDER_TIMEOUT_MS'),
          maxRetries: 0,
        });
      },
    },
    OpenAiProvider,
    AnthropicProvider,
    ProviderRegistry,
  ],
  exports: [ProviderRegistry],
})
export class ProvidersModule {}
