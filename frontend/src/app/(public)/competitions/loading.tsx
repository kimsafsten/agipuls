// The pages below read the URL with useParams, which needs a Suspense boundary when
// cacheComponents is on. This file provides it.
export default function Loading() {
  return <p>Laddar…</p>;
}
