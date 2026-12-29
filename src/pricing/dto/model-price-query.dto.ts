import { IsString, Matches } from 'class-validator';
import { MODEL_ID_PATTERN } from '../../chat/model-id';

export class ModelPriceQueryDto {
  @IsString()
  @Matches(MODEL_ID_PATTERN, { message: 'model must look like <provider>/<model>' })
  model: string;
}
