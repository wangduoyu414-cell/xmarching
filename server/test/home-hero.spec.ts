import { validateHeroCoordinates } from '../src/domain/site/home-hero';
import { HomeHeroSettingDto } from '../src/domain/site/home-hero.dto';
import { DEFAULT_SETTINGS } from '../prisma/seed/defaults';

test('hero coordinates include the image edges and reject an out-of-image lens mark', () => {
  const value = structuredClone(DEFAULT_SETTINGS.homeHero) as unknown as HomeHeroSettingDto;
  value.performers = [{ x: 0, y: 1, section: 'b' }];
  expect(() => validateHeroCoordinates(value)).not.toThrow();
  value.lenses.brass.markX = 1.01;
  expect(() => validateHeroCoordinates(value)).toThrow();
});
