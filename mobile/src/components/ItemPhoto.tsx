import React, { useEffect, useState } from 'react';
import { Image, ImageStyle, StyleProp } from 'react-native';
import { Item } from '../types';
import { itemImage, itemPhotoSource } from '../constants/itemImages';

interface ItemPhotoProps {
  item: Item;
  style?: StyleProp<ImageStyle>;
  fallback: React.ReactNode;
}

/**
 * Renders an item's photo: prefers the API-provided photo (including local
 * file/content URIs for a just-created listing), then the bundled demo image,
 * then the provided fallback (a category icon).
 */
export const ItemPhoto: React.FC<ItemPhotoProps> = ({ item, style, fallback }) => {
  const remote = item.photos?.[0];
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [remote, item.id]);

  const source = failed ? itemImage(item.id) : itemPhotoSource(item);
  if (!source) return <>{fallback}</>;

  return (
    <Image
      source={source}
      style={style}
      resizeMode="cover"
      onError={() => setFailed(true)}
    />
  );
};
