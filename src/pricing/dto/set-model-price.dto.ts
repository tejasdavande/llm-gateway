import { IsNumber, IsString, Matches, Max, Min } from 'class-validator';
import { MODEL_ID_PATTERN } from '../../chat/model-id';

export class SetModelPriceDto {
  @IsString()
  @Matches(MODEL_ID_PATTERN, { message: 'model must look like <provider>/<model>' })
  model: string;

  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  @Max(100_000)
  inputUsdPerMillion: number;

  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  @Max(100_000)
  outputUsdPerMillion: number;
}
