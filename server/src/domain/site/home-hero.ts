import { BizException } from '../../common/errors/biz.exception';
import { HomeHeroSettingDto } from './home-hero.dto';

export function validateHeroCoordinates(value: HomeHeroSettingDto) {
  const check = (x: number, y: number, field: string) => {
    if (x > value.width || y > value.height)
      throw new BizException('VALIDATION_FAILED', 400, [
        {
          field: 'value.' + field,
          message: 'Coordinates must remain inside the image',
        },
      ]);
  };
  value.performers.forEach((point, index) => check(point.x, point.y, `performers.${index}`));
  for (const [key, lens] of Object.entries(value.lenses)) {
    check(lens.x, lens.y, `lenses.${key}`);
    check(lens.markX, lens.markY, `lenses.${key}`);
  }
}
