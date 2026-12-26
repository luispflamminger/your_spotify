import { Download, IosShare, Link as LinkIcon } from "@mui/icons-material";
import { useEffect, useRef, useState } from "react";

import { Recap, RecapSlide } from "../../../services/apis/recap";
import { useIsGuest } from "../../../services/hooks/hooks";
import { Button, Dialog, ErrorState, Skeleton } from "../../../ui";
import { World, worldStyle } from "../art/worlds";
import { periodTitle } from "../format";
import { definitionOf } from "../slides/registry";
import { exportImage } from "./exportImage";
import { StageContext } from "./kit";

import s from "./ShareDialog.module.css";
import stage from "./Story.module.css";

interface ShareDialogProps {
  open: boolean;
  onClose: () => void;
  slide: RecapSlide;
  recap: Recap;
  world: World;
  answers: Partial<Record<string, string>>;
}

export function ShareDialog({ open, onClose, ...content }: ShareDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title="Share this slide" width={420}>
      {/* Only while it is open: the image is made when it appears. */}
      <ShareContent {...content} />
    </Dialog>
  );
}

function ShareContent({
  slide,
  recap,
  world,
  answers,
}: Omit<ShareDialogProps, "open" | "onClose">) {
  const canvas = useRef<HTMLDivElement>(null);
  const isGuest = useIsGuest();
  const [image, setImage] = useState<{ file: File; url: string }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState(false);
  const definition = definitionOf(slide);
  const name = `recap-${recap.period}-${slide.kind}.png`;

  useEffect(() => {
    let active = true;
    let url: string | undefined;
    exportImage(canvas.current!)
      .then((blob) => {
        if (active) {
          url = URL.createObjectURL(blob);
          setImage({
            file: new File([blob], name, { type: "image/png" }),
            url,
          });
        }
      })
      .catch((error) => {
        console.error(error);
        if (active) {
          setFailed(true);
        }
      });
    return () => {
      active = false;
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [name, attempt]);

  const file = image?.file;
  const canShare =
    file !== undefined &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] });
  const share = () => {
    if (!file) {
      return;
    }
    navigator
      .share({ files: [file], title: `Recap ${periodTitle(recap.period)}` })
      // The user closed the share sheet.
      .catch(() => {});
  };
  const copyLink = () => {
    const link = new URL(window.location.href);
    link.searchParams.set("slide", slide.kind);
    void navigator.clipboard.writeText(link.href).then(() => setCopied(true));
  };

  return (
    <div className={s.root}>
      <div className={s.capture} aria-hidden inert>
        <div ref={canvas} className={s.canvas} style={worldStyle(world)}>
          <div className={stage.stage}>
            <StageContext
              value={{ still: true, paused: true, answers, answer: () => {} }}>
              <definition.View slide={slide} recap={recap} />
            </StageContext>
          </div>
          <div
            className={s.signature}
            style={{ color: definition.chrome?.top }}>
            <strong>{periodTitle(recap.period)}</strong>
            <span>Recap</span>
          </div>
        </div>
      </div>

      {failed ? (
        <ErrorState
          what="the picture"
          onRetry={() => {
            setFailed(false);
            setAttempt(attempt + 1);
          }}
        />
      ) : image ? (
        <img
          className={s.preview}
          src={image.url}
          alt={definition.title(slide, recap)}
        />
      ) : (
        <div className={s.preview}>
          <Skeleton height="100%" />
        </div>
      )}
      <div className={s.actions}>
        {canShare && (
          <Button variant="primary" icon={<IosShare />} onClick={share}>
            Share
          </Button>
        )}
        <a
          className={s.download}
          href={image?.url}
          download={name}
          aria-disabled={!image}>
          <Download />
          Save picture
        </a>
        {/* A guest's link has the public token in it. */}
        {!isGuest && navigator.clipboard && (
          <Button variant="ghost" icon={<LinkIcon />} onClick={copyLink}>
            {copied ? "Copied" : "Copy link"}
          </Button>
        )}
      </div>
    </div>
  );
}
