/**
 * The carriage as it is found on opening the door, behind the front page and every page that opens
 * from it: a photograph of River's own room, not the room itself, so it costs an image and no more.
 * An upright screen has a picture of its own rather than a slice out of the wide one.
 */
export function CarriagePicture() {
  return (
    <picture className="carriage-picture">
      {(['avif', 'webp'] as const).map((type) => (
        <source
          key={`tall-${type}`}
          media="(max-aspect-ratio: 4/5)"
          type={`image/${type}`}
          srcSet={`/menu/night-train-tall-720.${type} 720w, /menu/night-train-tall-1080.${type} 1080w`}
          sizes="100vw"
        />
      ))}
      <source
        type="image/avif"
        srcSet="/menu/night-train-1600.avif 1600w, /menu/night-train-2560.avif 2560w"
        sizes="max(100vw, 178vh)"
      />
      <img
        src="/menu/night-train-1600.webp"
        srcSet="/menu/night-train-1600.webp 1600w, /menu/night-train-2560.webp 2560w"
        sizes="max(100vw, 178vh)"
        alt=""
        fetchPriority="high"
        decoding="async"
      />
    </picture>
  )
}
