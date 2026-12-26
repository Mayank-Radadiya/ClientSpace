// Deleting on the detail page can invalidate these queries while they are inactive.
export const projectListRefetchOptions = { refetchOnMount: true } as const;
