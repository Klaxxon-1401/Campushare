import { ImageSourcePropType } from 'react-native';

/**
 * Bundled demo photos for the seeded catalogue, keyed by item ID. Items without
 * a bundled photo (including user-created listings) fall back to a category icon.
 */
export const ITEM_IMAGES: Record<string, ImageSourcePropType> = {
  it_labcoat: require('../../assets/images/labcoat.png'),
  it_ti84: require('../../assets/images/calculator.png'),
  it_calc991: require('../../assets/images/calculator.png'),
  it_casio: require('../../assets/images/calculator.png'),
  it_blazer: require('../../assets/images/blazer.png'),
  it_dumbbells: require('../../assets/images/dumbbells.png'),
  it_drafting: require('../../assets/images/drafting.png'),
  it_shoes: require('../../assets/images/shoes.png'),
  it_fieldkit: require('../../assets/images/drafting.png'),
};

export const itemImage = (itemId: string): ImageSourcePropType | undefined => ITEM_IMAGES[itemId];
