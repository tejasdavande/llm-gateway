import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { AnthropicProvider } from './anthropic.provider';
import { OpenAiCompatibleProvider } from './openai-compatible.provider';
import { ProviderRegistry } from './provider-registry';
import { OLLAMA_CLIENT } from './provider-tokens';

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
    {
      provide: OLLAMA_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): OpenAI | null => {
        const baseURL = config.get<string>('OLLAMA_BASE_URL');
        if (!baseURL) {
          return null;
        }

        return new OpenAI({
          apiKey: 'ollama',
          baseURL,
          timeout: config.getOrThrow<number>('PROVIDER_TIMEOUT_MS'),
          maxRetries: 0,
        });
      },
    },
    AnthropicProvider,
    {
      provide: ProviderRegistry,
      inject: [OpenAI, OLLAMA_CLIENT, AnthropicProvider],
      useFactory: (openAi: OpenAI | null, ollama: OpenAI | null, anthropic: AnthropicProvider) =>
        new ProviderRegistry([
          new OpenAiCompatibleProvider('openai', openAi),
          anthropic,
          new OpenAiCompatibleProvider('ollama', ollama, 'max_tokens'),
        ]),
    },
  ],
  exports: [ProviderRegistry],
})
export class ProvidersModule {}
