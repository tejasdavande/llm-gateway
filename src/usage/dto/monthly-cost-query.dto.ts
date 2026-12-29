import { IsOptional, Matches } from 'class-validator';

export class MonthlyCostQueryDto {
  @IsOptional()
  @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/, { message: 'month must look like YYYY-MM' })
  month?: string;
}
