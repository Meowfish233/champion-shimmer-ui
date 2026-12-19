import Schema from '@deepseek-ai/schemastery'

/**
 * Profile-owned preferences. All feature switches are volatile: changing one
 * updates the live client without restarting the plugin. `hero` and `portrait`
 * are hidden legacy fields kept only so older profiles still validate; the
 * welcome artwork is controlled solely by the visible `wordmark` switch. The
 * hidden migration flag keeps the upstream config-form shape valid.
 */
export const Config = Schema.object(Object.fromEntries([
  'ambient', 'wordmark', 'field', 'wave', 'ripple', 'thinkingSphere', 'thinkingLabel',
  'glass', 'effortBadge', 'sidebarDots', 'sidebarRail', 'bold', 'focusRing', 'diff',
  'reading', 'code',
].map(key => [key, Schema.boolean().default(true).volatile()]).concat([
  ['hero', Schema.boolean().default(true).volatile().hidden()],
  ['portrait', Schema.boolean().default(false).volatile().hidden()],
  ['settingsMigrated', Schema.boolean().default(false).volatile().hidden()],
])))

export function apply(ctx) {
  ctx.inject(['settings'], scope => {
    scope.effect(() => scope.settings.configure({ auto: false }, ctx.fiber), 'champion-shimmer-ui: preferences')
  })
}
