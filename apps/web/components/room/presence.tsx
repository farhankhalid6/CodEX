"use client";

export interface Peer {
  clientId: number;
  name: string;
  color: string;
  isSelf: boolean;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
}

interface Props {
  peers: Peer[];
  onRenameSelf: () => void;
}

export function Presence({ peers, onRenameSelf }: Props) {
  const visible = peers.slice(0, 5);
  const extra = peers.length - visible.length;

  return (
    <div className="flex items-center gap-2">
      <div className="hidden items-center sm:flex">
        {visible.map((peer, index) => (
          <button
            key={peer.clientId}
            type="button"
            onClick={peer.isSelf ? onRenameSelf : undefined}
            title={
              peer.isSelf
                ? `${peer.name} (you) — click to rename`
                : `${peer.name}${peer.isSelf ? " (you)" : ""}`
            }
            className="relative grid size-8 place-items-center rounded-full border-2 border-panel text-[10px] font-bold text-white transition-transform hover:z-20 hover:-translate-y-0.5"
            style={{
              backgroundColor: peer.color,
              marginLeft: index === 0 ? 0 : -9,
              zIndex: 20 - index,
            }}
          >
            {initials(peer.name)}
            {peer.isSelf ? (
              <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-panel bg-success" />
            ) : null}
          </button>
        ))}

        {extra > 0 ? (
          <span
            className="grid size-8 place-items-center rounded-full border-2 border-panel bg-panel2 text-[10px] font-semibold text-muted"
            style={{ marginLeft: -9 }}
            title={peers
              .slice(5)
              .map((peer) => peer.name)
              .join(", ")}
          >
            +{extra}
          </span>
        ) : null}
      </div>

      <span className="chip" title={`${peers.length} connected`}>
        <span className="size-1.5 rounded-full bg-success" />
        {peers.length}
      </span>
    </div>
  );
}
