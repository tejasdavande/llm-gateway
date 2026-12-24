import { IsString, Matches, MaxLength } from 'class-validator';
import { UpdateApiKeyDto } from './update-api-key.dto';

export class CreateApiKeyDto extends UpdateApiKeyDto {
  @IsString()
  @MaxLength(100)
  @Matches(/\S/, { message: 'name must not be blank' })
  name: string;
}
