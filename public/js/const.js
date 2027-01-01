// Vocabulary shared by the server rules and both portals.
export const PLATFORMS = ['Instagram', 'YouTube', 'X', 'LinkedIn', 'Facebook'];
export const FORMATS = ['Reel', 'Story', 'Post', 'Video', 'Short', 'Event visit'];
export const ROLES = {
  admin: { name: 'Admin', does: 'Edits everything and manages who has access' },
  editor: { name: 'Can edit', does: 'Edits campaigns, influencers and clients' },
  viewer: { name: 'Read only', does: 'Sees everything internal, changes nothing' },
  client: { name: 'Client', does: 'Client portal only, for their own brand' },
};
export const STATUS = {
  draft: 'Setup', in_review: 'With client', changes: 'Changes needed', approved: 'Approved',
  live: 'Live', completed: 'Completed', cancelled: 'Cancelled',
};
export const CLIENT_STATUS = {
  draft: 'Being updated', in_review: 'Ready for your review', changes: 'Being updated', approved: 'Approved',
  live: 'Live', completed: 'Completed', cancelled: 'Cancelled',
};
