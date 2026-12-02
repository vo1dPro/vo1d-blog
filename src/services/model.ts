export interface Page<T> {
  items: T[]
  page: number
  pageSize: number
  total: number
  totalPages: number
}

/** Neutral colours the server samples from an image (#rrggbb); null for assets not yet sampled. */
export interface MediaPalette {
  dominant: string
  average: string
  accent: string
}

export interface Media {
  id: number
  url: string
  mimeType: string
  sizeBytes: number
  width: number
  height: number
  altText: string | null
  kind: 'IMAGE' | 'PHOTO_ORIGINAL' | 'PHOTO_THUMBNAIL'
  palette: MediaPalette | null
  createdAt: string
}

export interface OrderedContent {
  id: number
  isVisible: boolean
  sortOrder: number
  createdAt: string
  updatedAt: string
}
