import { InputError } from '../core/errors.js';
import { defaultPreset } from './default.js';
import { nextPreset } from './next.js';
import type { Preset, PresetContext } from './types.js';

/** Framework presets tried by `--preset auto`, in order. */
export const presets: readonly Preset[] = [nextPreset];

export const PRESET_NAMES = ['auto', defaultPreset.name, ...presets.map((p) => p.name)];

/** `auto` picks the first matching preset; `none` disables framework knowledge. */
export function resolvePreset(name: string, context: PresetContext): Preset {
  if (name === 'auto') return presets.find((p) => p.matches(context)) ?? defaultPreset;
  if (name === defaultPreset.name) return defaultPreset;
  const preset = presets.find((p) => p.name === name);
  if (!preset) {
    throw new InputError(`Unknown preset "${name}". Use one of: ${PRESET_NAMES.join(', ')}.`);
  }
  return preset;
}

export { defaultPreset, nextPreset };
export type { Preset, PresetContext } from './types.js';
