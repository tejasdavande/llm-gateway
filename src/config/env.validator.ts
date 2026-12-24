import { plainToInstance } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

class EnvironmentVariables {
  @IsNumber()
  PORT: number;

  @IsString()
  @Matches(/^\S+$/)
  REDIS_HOST: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  REDIS_PORT: number;

  @IsString()
  @Matches(/^postgres(ql)?:\/\/\S+$/, { message: 'DATABASE_URL must be a postgresql:// url' })
  DATABASE_URL: string;

  @IsString()
  @MinLength(32)
  @Matches(/^\S+$/)
  ADMIN_API_KEY: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  OPENAI_API_KEY?: string;

  @IsOptional()
  @IsUrl({ require_tld: false, protocols: ['http', 'https'] })
  OPENAI_BASE_URL?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  ANTHROPIC_API_KEY?: string;

  @IsOptional()
  @IsUrl({ require_tld: false, protocols: ['http', 'https'] })
  ANTHROPIC_BASE_URL?: string;

  @IsInt()
  @Min(1)
  @Max(128_000)
  ANTHROPIC_MAX_TOKENS: number = 4096;

  @IsOptional()
  @IsUrl({ require_tld: false, protocols: ['http', 'https'] })
  OLLAMA_BASE_URL?: string;

  @IsInt()
  @Min(1000)
  PROVIDER_TIMEOUT_MS: number = 60_000;

  @IsInt()
  @Min(0)
  @Max(5)
  PROVIDER_MAX_RETRIES: number = 2;

  @IsInt()
  @Min(1)
  @Max(10_000)
  PROVIDER_RETRY_BASE_MS: number = 500;

  @IsInt()
  @Min(1)
  @Max(100_000)
  RATE_LIMIT_REQUESTS_PER_MINUTE: number = 60;
}

export function validate(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false });

  if (errors.length > 0) {
    throw new Error(errors.toString());
  }

  return validated;
}
