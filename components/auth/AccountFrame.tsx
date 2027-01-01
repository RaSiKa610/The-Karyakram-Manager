import Link from 'next/link';
import Image from 'next/image';

export default function AccountFrame({
  children,
  artwork,
}: {
  children: React.ReactNode;
  artwork: React.ReactNode;
}) {
  return (
    <div id="ka-tour">
      <div className="ka-main">
        <div className="ka-art">{artwork}</div>
        <div className="ka-pane">
          <div className="ka-inner">
            <Link href="/" className="brandLink">
              <Image
                unoptimized
                priority
                width={746}
                height={192}
                className="ka-logo"
                src="/home/logo.svg"
                alt="Karyakram home"
              />
            </Link>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
