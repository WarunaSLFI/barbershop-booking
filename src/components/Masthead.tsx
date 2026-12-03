export function Masthead({ linkHref, linkLabel }: { linkHref: string; linkLabel: string }) {
  return (
    <header className="masthead">
      <div className="identity">
        <span className="monogram" aria-hidden="true">
          B
        </span>{' '}
        Barbershop Booking
      </div>
      <a className="view-link" href={linkHref}>
        {linkLabel}
      </a>
    </header>
  );
}
