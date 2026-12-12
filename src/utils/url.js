// Browser navigation adapter. Pure parsing lives in navigationCore so it can
// be tested without booting React or the persisted search-engine store.
import { useSearchStore } from '@/store/searchStore';
import { isUrlLike, prettyLabel, resolveNavigationInput } from './navigationCore';

export { isUrlLike, prettyLabel };

export function resolveNavigation(input) {
  return resolveNavigationInput(input, (query) => useSearchStore.getState().searchUrlFor(query));
}
