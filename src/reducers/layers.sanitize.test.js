import layers, {
  sanitizeOverlayLayers,
  HUB_TYPE_ALL,
  HUB_TYPE_VIRTUAL
} from './layers.js';

describe('overlay hub type', () => {
  it('defaults to all hubs when missing or invalid', () => {
    expect(sanitizeOverlayLayers(undefined).hub_type).toBe(HUB_TYPE_ALL);
    expect(sanitizeOverlayLayers({ hub_type: 'foo' }).hub_type).toBe(HUB_TYPE_ALL);
  });

  it('keeps a valid hub type', () => {
    expect(sanitizeOverlayLayers({ hub_type: HUB_TYPE_VIRTUAL }).hub_type).toBe(HUB_TYPE_VIRTUAL);
  });

  it('sets the hub type and ignores invalid values', () => {
    const state = layers(undefined, { type: 'LAYER_SET_OVERLAY_HUB_TYPE', payload: HUB_TYPE_VIRTUAL });
    expect(state.overlay_layers.hub_type).toBe(HUB_TYPE_VIRTUAL);

    const unchanged = layers(state, { type: 'LAYER_SET_OVERLAY_HUB_TYPE', payload: 'foo' });
    expect(unchanged).toBe(state);
  });
});
