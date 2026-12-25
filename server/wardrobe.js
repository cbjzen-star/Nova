import { randomUUID } from 'node:crypto';
import { chestItem } from '../public/chests.js';
import { cleanAppearance } from './store.js';

// Store presets in local app state, independent of the ephemeral Electron port.
export function wardrobeOf(state) {
  return state.wardrobe ?? { favorites: [], outfits: [] };
}

export function updateWardrobe(state, body) {
  const { favorites, outfits } = wardrobeOf(state);
  if (body.action === 'favorite' && typeof body.id === 'string' && chestItem(body.id)) {
    const ids = new Set(favorites);
    if (body.on === true) ids.add(body.id);
    else ids.delete(body.id);
    return { favorites: [...ids], outfits };
  }
  if (body.action === 'remove' && outfits.some(o => o.id === body.id)) {
    return { favorites, outfits: outfits.filter(o => o.id !== body.id) };
  }
  if (body.action === 'save') {
    const name = String(body.name ?? '').trim().slice(0, 48);
    if (!name) throw Error('Name this outfit first.');
    if (outfits.some(o => o.name.toLowerCase() === name.toLowerCase())) throw Error('That outfit name is in use.');
    const look = cleanAppearance(body.appearance);
    if (!look) throw Error('Choose a look to save.');
    if (outfits.length >= 100) throw Error('Remove an outfit before saving more than 100.');
    return { favorites, outfits: [{ id: randomUUID(), name, appearance: look }, ...outfits] };
  }
  throw Error('Unknown wardrobe action or item.');
}
