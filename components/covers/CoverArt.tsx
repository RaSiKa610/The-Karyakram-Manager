import { coverSource, type Cover } from '@/lib/covers';
import styles from './covers.module.css';

export default function CoverArt({
  event,
  thumbnail = false,
  fill = false,
  preview,
}: {
  event: Cover;
  thumbnail?: boolean;
  fill?: boolean;
  preview?: string;
}) {
  const position = event.coverX + '% ' + event.coverY + '%';
  const src = preview ?? coverSource(event, thumbnail);
  return (
    <span aria-hidden="true" className={fill ? styles.fill : styles.banner}>
      <span
        className={styles.art}
        style={{
          ...(!thumbnail && src.startsWith('/api/covers/')
            ? {
                '--cover-large': 'url("' + src + '?size=desktop")',
                '--cover-small': 'url("' + src + '?size=mobile")',
              }
            : { backgroundImage: 'url("' + src + '")' }),
          backgroundPosition: position,
          transformOrigin: position,
          transform: 'scale(' + event.coverZoom / 100 + ')',
        }}
      />
      <span className={styles.tint} style={{ opacity: event.coverShade / 100 }} />
    </span>
  );
}
