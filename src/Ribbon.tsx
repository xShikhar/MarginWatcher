import narrow from './ribbon-1120.webp'
import wide from './ribbon-2140.webp'

// Static artwork. The browser picks one size and can reuse it on every visit.
// See research/render-ribbon.mjs for the source curves.
export function Ribbon() {
  return (
    <div className="ribbon" aria-hidden="true">
      <picture>
        <source media="(max-width: 1024px)" srcSet={narrow} />
        <img src={wide} width="2140" height="764" decoding="async" fetchPriority="low" alt="" />
      </picture>
    </div>
  )
}
