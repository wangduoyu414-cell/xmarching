import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { PublicContentQueryDto } from '../content/shared.dto';
export class WorkLikeDto {
  @ApiProperty() liked!: boolean;
  @ApiProperty({ type: 'integer' }) likeCount!: number;
}
export class WorkFavoriteDto {
  @ApiProperty() favorited!: boolean;
  @ApiProperty({ type: 'integer' }) favoriteCount!: number;
}
export class FavoritesQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional({ enum: ['WORK'], default: 'WORK' }) @IsIn(['WORK']) type = 'WORK';
}
