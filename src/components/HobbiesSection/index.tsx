import { useState } from 'react'
import SectionTitle, { SectionSubtitle } from '../SectionTitle'
import BookLibrary from '../BookLibrary'
import GameMusicPlayer from '../GameMusicPlayer'
import PhotoVelocityGallery from '../PhotoVelocityGallery'
import { getBooks } from '@/services/books'
import { getGames } from '@/services/games'
import { getPhotos } from '@/services/photos'
import { usePublicQuery } from '@/hooks/usePublicQuery'
import QueryContent from '../QueryContent'

export default function HobbiesSection() {
  const [showPhotos, setShowPhotos] = useState(true)
  const books = usePublicQuery(getBooks)
  const games = usePublicQuery(getGames)
  // Fetched here so collapsing the gallery keeps its photos instead of refetching.
  const photos = usePublicQuery(getPhotos)

  return (
    <section id="hobbies" className="py-24">
      <div className="mx-auto max-w-6xl px-6">
        <SectionTitle index="03" title="Hobbies" />

        <div className="mb-14">
          <SectionSubtitle label="Books" count={books.status === 'success' ? books.data.length : undefined} />

          <QueryContent query={books} label="books" isEmpty={items => items.length === 0}>
            {items => <BookLibrary books={items} />}
          </QueryContent>
        </div>

        <div className="mb-14">
          <SectionSubtitle label="Games" count={games.status === 'success' ? games.data.length : undefined} />

          <QueryContent query={games} label="games" isEmpty={items => items.length === 0}>
            {items => <GameMusicPlayer games={items} />}
          </QueryContent>
        </div>

        <div>
          <SectionSubtitle
            label="Photos"
            count={photos.status === 'success' ? photos.data.length : undefined}
            expanded={showPhotos}
            controls="photo-gallery-panel"
            onToggle={() => setShowPhotos(v => !v)}
          />

          {/* Stays mounted while collapsed; only its height animates. */}
          <div id="photo-gallery-panel" className="disclosure-panel" data-expanded={showPhotos} inert={!showPhotos}>
            <div className="disclosure-panel__inner">
              <QueryContent query={photos} label="photos" isEmpty={items => items.length === 0}>
                {items => <PhotoVelocityGallery photos={items} paused={!showPhotos} />}
              </QueryContent>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
