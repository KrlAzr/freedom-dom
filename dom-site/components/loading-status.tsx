export function LoadingStatus({children}: {children: React.ReactNode}) {
  return (
    <p className="loading-status" role="status">
      <img src="/favicon.svg?v=freedom" width="32" height="32" alt="" />
      {children}
    </p>
  );
}
