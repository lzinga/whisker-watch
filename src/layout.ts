import bay from './bay.json' with { type: 'json' }
import { compile, coast, withGate, routes, type Ground } from './contours.ts'
import park from './waves.json' with { type: 'json' }
import small from './hall.json' with { type: 'json' }
import large from './grand.json' with { type: 'json' }

export type Terrain = Pick<typeof small, 'width' | 'height' | 'walls'> & { ground?: Ground }
const point = ([x, y]: number[]) => ({ x, y })
function build(plan: typeof small, ground?: Ground) {
  const { width, height, walls, gates } = plan
  const exhibits = walls.slice(0, 4).map(point)
  return {
    ...plan,
    ground,
    tracks: ground === coast ? routes : undefined,
    exhibits,
    targets: [...exhibits, ...gates.map(point)],
    cells: plan.stations.map(point),
    // Rays run hundreds of times per frame. Reuse the collision lists when a gate closes.
    closed: gates.map((door) => ({
      width,
      height,
      walls: [...walls, door],
      ground: ground ? withGate(ground, door) : undefined,
    })),
  }
}
export const layouts = {
  gallery: build(small),
  grand: build(large),
  waves: build(park, coast),
  bay: build(bay, { shore: compile(bay.shore), islands: bay.islands.map(compile) }),
}
export type Layout = typeof layouts.gallery
export type Variant = keyof typeof layouts
export type Venue = 'museum' | 'waves' | 'bay'
// Screen-space scale of the floor's Y axis in each orthographic view.
export const floorTilt = (overview: boolean) => (overview ? 0.825 : 0.715)
export const titles = {
  gallery: 'Lights Out',
  grand: 'Grand Gallery',
  waves: 'Wild Waves',
  bay: 'Lantern Bay',
}
export const attractions = ['Wild Thing', 'Wave Pool', 'Ferris Wheel', 'Water Slides']
export const sizeFor = (players: number, venue: Venue = 'museum'): Variant =>
  venue !== 'museum' ? venue : players >= 5 ? 'grand' : 'gallery'
export function terrain(r: { variant: Variant; effect: number; effectTime: number }): Terrain {
  const plan = layouts[r.variant]
  return (r.effectTime > 0 && plan.closed[r.effect - plan.exhibits.length]) || plan
}
