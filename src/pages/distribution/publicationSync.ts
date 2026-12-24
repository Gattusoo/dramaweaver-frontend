import type { Publication, PublicationStatus, SyncStatus } from '@/types/distribution'

const SYNC_TARGETS: Record<PublicationStatus, SyncStatus[]> = {
  PENDING: ['uploading'],
  REJECTED: ['uploading'],
  UPLOADING: ['reviewing'],
  REVIEWING: ['published', 'rejected'],
  PUBLISHED: [],
  FAILED: [],
}

export function publicationSyncTargets(publication: Publication): SyncStatus[] {
  return SYNC_TARGETS[publication.status] ?? []
}
