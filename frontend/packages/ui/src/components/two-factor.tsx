import { cn } from "../lib/cn";
import { Button } from "./button";

export interface TotpQrProps {
  /** SVG markup made by the server. */
  svg: string;
  secretKey: string;
  labels: { qr: string; scan: string; manual: string };
  /** The key runs inside the sentence instead of in its own box. */
  inlineKey?: boolean;
}

/** The QR of a second factor and its key, to type it by hand. */
export function TotpQr({ svg, secretKey, labels, inlineKey }: TotpQrProps) {
  const key = secretKey.replace(/(.{4})(?=.)/g, "$1 ");
  return (
    <div className="flex flex-wrap items-start gap-4.5">
      {/* As an image, never as markup: the SVG comes from the server. */}
      <img
        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
        alt={labels.qr}
        className="size-33 shrink-0 rounded-lg border p-2"
      />
      <div className="grid min-w-55 flex-1 gap-2">
        <p className="font-semibold">{labels.scan}</p>
        {inlineKey ? (
          <p className="text-[0.8125rem] text-muted-foreground">
            {labels.manual}{" "}
            <strong className="tracking-widest break-words text-foreground">{key}</strong>
          </p>
        ) : (
          <>
            <p className="text-[0.8125rem] text-muted-foreground">{labels.manual}</p>
            <p className="rounded-lg bg-muted px-2.5 py-2 text-sm font-bold tracking-widest break-words">
              {key}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export interface BackupCodeListProps {
  codes: string[];
  labels: { title?: string; help?: string; download: string; copy: string; fileName: string };
  /** Keeps two columns in a narrow card, where four would break a code in half. */
  narrow?: boolean;
  onCopied(): void;
  onCopyFailed(): void;
}

export function BackupCodeList({
  codes,
  labels,
  narrow,
  onCopied,
  onCopyFailed,
}: BackupCodeListProps) {
  const text = codes.join("\n");

  const copy = () => navigator.clipboard.writeText(text).then(onCopied, onCopyFailed);

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = Object.assign(document.createElement("a"), {
      href: url,
      download: labels.fileName,
    });
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid gap-2.5">
      {labels.title ? <p className="font-semibold">{labels.title}</p> : null}
      {labels.help ? <p className="text-[0.8125rem] text-muted-foreground">{labels.help}</p> : null}
      <ul
        className={cn(
          "grid grid-cols-2 gap-x-5 gap-y-2.5 rounded-xl bg-muted p-4 text-sm font-bold tracking-wide",
          !narrow && "sm:grid-cols-4",
        )}
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2.5">
        <Button type="button" variant="outline" onClick={download}>
          {labels.download}
        </Button>
        <Button type="button" variant="outline" onClick={() => void copy()}>
          {labels.copy}
        </Button>
      </div>
    </div>
  );
}
