import type { EnvironmentSpeechModel, SpeechBenchmarkTier } from "@t3tools/contracts/speech";
import { speechModelDownloadPercent, type SpeechRecommendationRole } from "@t3tools/shared/speech";
import { T, useGT, Var } from "gt-react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowUpDownIcon,
  CheckIcon,
  DownloadIcon,
  InfoIcon,
  RefreshCwIcon,
  Trash2Icon,
  UnplugIcon,
  XIcon,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { Button } from "../ui/button";
import {
  AlertDialog,
  AlertDialogPopup,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogClose,
  AlertDialogFooter,
} from "../ui/alert-dialog";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { ModelBenchmarks } from "./SpeechModelComparison";
import type { SpeechModelSort } from "./speechModelBrowser";
import "./voiceCatalog.css";

export type ModelCardProps = {
  readonly model: EnvironmentSpeechModel;
  readonly comparisonLanguages: readonly string[];
  readonly recommendation: SpeechRecommendationRole | undefined;
  readonly benchmarkTier: SpeechBenchmarkTier | undefined;
  readonly busy: boolean;
  readonly canCancel: boolean;
  readonly single: boolean;
  readonly grouped: boolean;
  readonly onDownload: () => void;
  readonly onSelect: () => void;
  readonly onCancel: () => void;
  readonly onDelete: () => void;
  readonly onDismiss: () => void;
  readonly testControls?: ReactNode;
  readonly children?: ReactNode;
};

export function VoiceCatalogHeader({
  sort,
  reverse,
  onSort,
}: {
  sort: SpeechModelSort;
  reverse: boolean;
  onSort: (sort: SpeechModelSort) => void;
}) {
  const gt = useGT();
  const columns = { accuracy: gt`Accuracy`, speed: gt`Speed`, size: gt`Size` };
  return (
    <div data-voice="grid" data-voice-heading className="text-xs text-muted-foreground">
      <span className="col-span-2">{gt`Model`}</span>
      {(["accuracy", "speed", "size"] as const).map((key) => {
        const Icon =
          sort !== key
            ? ArrowUpDownIcon
            : reverse !== (key === "accuracy")
              ? ArrowDownIcon
              : ArrowUpIcon;
        return (
          <button
            type="button"
            key={key}
            aria-pressed={sort === key}
            onClick={() => onSort(key)}
            className="flex cursor-pointer items-center gap-1 hover:text-foreground focus-visible:outline-ring"
          >
            {columns[key]}
            <Icon className="size-3 shrink-0" />
          </button>
        );
      })}
    </div>
  );
}

function DeleteModel({ model, busy, onDelete }: ModelCardProps) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const label = model.linkedFrom
    ? gt`Stop using your ${{ name: model.name }} file; the file stays on disk`
    : gt`Delete ${{ name: model.name }}`;
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <SharedTooltipTrigger
        label={label}
        render={
          <Button
            ref={trigger}
            size="icon-sm"
            variant="ghost-muted"
            disabled={busy}
            aria-label={label}
            onClick={() => setOpen(true)}
          />
        }
      >
        {model.linkedFrom ? <UnplugIcon /> : <Trash2Icon />}
      </SharedTooltipTrigger>
      <AlertDialogPopup finalFocus={trigger}>
        <AlertDialogHeader>
          <AlertDialogTitle>{label}</AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="outline" />}>{gt`Cancel`}</AlertDialogClose>
          <AlertDialogClose
            render={<Button variant="destructive" disabled={busy} onClick={onDelete} />}
          >
            {model.linkedFrom ? gt`Unlink` : gt`Delete`}
          </AlertDialogClose>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}

export function ModelCard(props: ModelCardProps) {
  const gt = useGT();

  const locale = useFormattingLocale();
  const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const { model, benchmarkTier, comparisonLanguages } = props;
  const score = model.benchmark?.accuracy[comparisonLanguages[0] ?? "en"];
  const seconds = benchmarkTier ? model.benchmark?.secondsPer30s[benchmarkTier] : null;
  const accuracy = score ? `${decimal.format(Math.max(0, 100 - score.errorPercent))}%` : "–";
  const speed = seconds == null ? "–" : `${decimal.format(seconds)} s`;
  const size =
    model.size >= 1e9
      ? `${decimal.format(model.size / 1e9)} GB`
      : `${decimal.format(Math.round(model.size / 1e6))} MB`;
  const installed = model.state === "installed";
  const downloading = model.state === "downloading" || model.state === "verifying";
  const failure = model.state === "downloadable" ? model.downloadFailure : undefined;
  const percent = speechModelDownloadPercent(model.downloaded ?? 0, model.size);
  const action = failure ? gt`Retry` : gt`Download`;
  const notes = (
    <div className="max-w-72 space-y-1">
      {model.description && <p>{model.description}</p>}
      {props.recommendation ? (
        <p>
          {props.recommendation === "recommended"
            ? gt`Recommended`
            : props.recommendation === "faster"
              ? gt({ context: "speech model badge, quicker than Recommended" })`Faster`
              : gt`More accurate`}
        </p>
      ) : null}
      {model.supportsStreaming ? (
        <p>{gt`This model can transcribe speech while you record.`}</p>
      ) : null}
      {model.supportsTranslation ? (
        <p>{gt`Can write English text from speech in another language. Turn on Translate to English to use it.`}</p>
      ) : null}
      <ModelBenchmarks
        model={model}
        languages={comparisonLanguages}
        tier={benchmarkTier}
        facts={[model.languages.join(", "), size]}
      />
    </div>
  );
  return (
    <div data-voice="row" data-model-id={model.id}>
      <div data-voice="grid" className="text-sm tabular-nums">
        <div data-voice="name" className="flex min-w-0 items-center gap-1 font-medium">
          <span className="wrap-anywhere">{model.name}</span>
          {props.recommendation === "recommended" ? (
            <span className="sr-only">{gt`Recommended`}</span>
          ) : null}
          <SharedTooltipTrigger
            label={notes}
            render={
              <button
                type="button"
                aria-label={model.name}
                className="cursor-help text-muted-foreground focus-visible:outline-ring"
              />
            }
          >
            <InfoIcon className="size-3" />
          </SharedTooltipTrigger>
        </div>
        <div data-voice="test">{props.testControls}</div>
        <div data-voice="metrics">
          <span>
            {accuracy}
            <span data-voice="mobile"> {gt`Accuracy`}</span>
          </span>
          <span>{speed}</span>
          <span>{size}</span>
        </div>
        {installed ? (
          <>
            <div data-voice="select">
              {model.active ? (
                <span className="inline-flex h-full w-full items-center justify-center gap-1 rounded-md bg-success/15 font-medium text-success-foreground">
                  <CheckIcon className="size-3.5" />
                  {props.single ? gt`In use` : gt`Selected`}
                </span>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={props.busy}
                  onClick={props.onSelect}
                >{gt`Select`}</Button>
              )}
            </div>
            <div data-voice="delete">
              <DeleteModel {...props} />
            </div>
          </>
        ) : downloading ? (
          <div data-voice="transfer">
            <span className="text-xs">
              {model.state === "verifying"
                ? gt`Verifying download…`
                : gt`${{ percent }}% downloaded`}
            </span>
            <Button
              size="icon-sm"
              variant="ghost-muted"
              aria-label={gt`Cancel ${{ name: model.name }} download`}
              disabled={!props.canCancel}
              onClick={props.onCancel}
            >
              <XIcon />
            </Button>
          </div>
        ) : (
          <div data-voice="transfer">
            <Button
              size="sm"
              variant="outline"
              disabled={props.busy}
              aria-label={action}
              onClick={props.onDownload}
            >
              <span data-voice="download-icon">
                {failure ? (
                  <RefreshCwIcon className="size-3.5" />
                ) : (
                  <DownloadIcon className="size-3.5" />
                )}
              </span>
              <span data-voice="download-label">{action}</span>
            </Button>
            {failure && (
              <Button
                size="icon-sm"
                variant="ghost-muted"
                aria-label={gt`Dismiss`}
                onClick={props.onDismiss}
              >
                <XIcon />
              </Button>
            )}
          </div>
        )}
      </div>
      {model.linkedFrom ? (
        <p className="mt-1 break-all text-xs text-muted-foreground">
          <T>
            Using your file at <Var>{model.linkedFrom}</Var>
          </T>
        </p>
      ) : null}
      {downloading ? (
        <div
          role="progressbar"
          aria-label={gt`${{ name: model.name }} download progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-2 h-1 overflow-hidden rounded-full bg-muted forced-colors:border"
        >
          <div
            className="h-full bg-primary transition-transform motion-reduce:transition-none"
            style={{ transform: `scaleX(${percent / 100})`, transformOrigin: "left" }}
          />
        </div>
      ) : null}
      {failure ? (
        <p role="status" className="mt-1 text-xs text-destructive-foreground">
          {!props.grouped && <strong>{gt`Download failed`} · </strong>}
          {failure.message}{" "}
          {failure.resumable
            ? gt`Resume from ${{ percent: speechModelDownloadPercent(failure.downloadedBytes, model.size) }}%`
            : gt`Restart from 0%`}
        </p>
      ) : null}
      {props.children}
    </div>
  );
}
