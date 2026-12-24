import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class UpdateApiKeyDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100_000)
  requestsPerMinute?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2_000_000_000)
  monthlyTokenBudget?: number | null;
}
