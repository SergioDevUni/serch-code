import { useId, useRef, useState } from "react";
import { T, useGT } from "gt-react";
import { useNavigate } from "@tanstack/react-router";
import { finishCustomSnooze } from "./customSnoozeDialogStore";
import {
  localSnoozeDate,
  localSnoozeTime,
  resolveCustomSnooze,
  type CustomSnoozeInput,
} from "@t3tools/client-runtime/state/thread-settled";
import { Button } from "./ui/button";
import { CalendarIcon } from "lucide-react";
import { Calendar } from "./ui/calendar";
import { weekStartsOn } from "../timestampFormat";
import { useNowMinute } from "../hooks/useNowMinute";
import { useFormattingLocale } from "../i18n/I18nProvider";
import { Popover, PopoverTrigger, PopoverPopup } from "./ui/popover";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Toggle, ToggleGroup } from "./ui/toggle-group";
import { Select, SelectTrigger, SelectValue, SelectPopup, SelectItem } from "./ui/select";
import {
  NumberField,
  NumberFieldGroup,
  NumberFieldInput,
  NumberFieldDecrement,
  NumberFieldIncrement,
} from "./ui/number-field";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogPanel,
  DialogFooter,
} from "./ui/dialog";

function startOfLocalDay(ms: number) {
  const day = new Date(ms);
  day.setHours(0, 0, 0, 0);
  return day;
}

function ReturnSummary({ iso }: { iso: string }) {
  const locale = useFormattingLocale();
  const date = new Date(iso);
  const minutes = date.getMinutes();
  const hours = date.getHours() % 12;
  const clockHand =
    "absolute bottom-1/2 left-[calc(50%-1px)] w-0.5 origin-bottom motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-(--ease-micro)";
  return (
    <div className="@container" aria-live="polite">
      <div className="flex items-center gap-3 p-2.5">
        <div
          aria-hidden
          className="relative aspect-square w-[clamp(52px,19cqi,70px)] shrink-0 rounded-full border-2 border-current"
        >
          {Array.from({ length: 12 }, (_, index) => (
            <span
              key={index}
              className="absolute inset-0 flex justify-center"
              style={{ transform: `rotate(${index * 30}deg)` }}
            >
              <span className="h-[9%] w-px bg-current" />
            </span>
          ))}
          <span
            className={`${clockHand} h-[27%] bg-current`}
            style={{ transform: `rotate(${hours * 30 + minutes / 2}deg)` }}
          />
          <span
            className={`${clockHand} h-[39%] bg-ring`}
            style={{ transform: `rotate(${minutes * 6}deg)` }}
          />
        </div>
        <div className="min-w-0 text-sm">
          <div className="text-muted-foreground">
            <T>Returns to Active</T>
          </div>
          <time dateTime={iso} className="font-medium">
            {date.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "short" })},{" "}
            <bdi className="whitespace-nowrap">
              {date.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}
            </bdi>
          </time>
        </div>
      </div>
    </div>
  );
}

export function CustomSnoozeDialog() {
  const gt = useGT();
  const locale = useFormattingLocale();
  const id = useId();
  const navigate = useNavigate();
  const [initial] = useState(() => new Date(Date.now() + 3_600_000));
  const nowMinute = useNowMinute();
  // Follows the clock so a dialog left open past midnight stops offering yesterday.
  const today = startOfLocalDay(Date.parse(`${nowMinute}Z`));
  const [mode, setMode] = useState<CustomSnoozeInput["mode"]>("date");
  const [date, setDate] = useState(initial);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [time, setTime] = useState(localSnoozeTime(initial));
  const [amount, setAmount] = useState("2");
  const [unit, setUnit] = useState<"minutes" | "hours" | "days">("hours");
  const [error, setError] = useState<string | null>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);
  // Base UI reports no number for text it can't parse, so remember what was typed since the last one.
  const unparsedAmounts = useRef(new Set<string>());
  const input: CustomSnoozeInput =
    mode === "date" ? { mode, date: localSnoozeDate(date), time } : { mode, amount, unit };
  const preview = resolveCustomSnooze(input, new Date(`${nowMinute}Z`));
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) finishCustomSnooze(null);
      }}
    >
      <DialogPopup className="sm:max-w-[478px]" showCloseButton={false}>
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            const unparsed = unparsedAmounts.current.has(amountInputRef.current?.value ?? "");
            // Base UI redisplays the stored amount after blur, so drop it or a second submit reuses it.
            if (unparsed) setAmount("");
            const snoozedUntil = unparsed ? null : resolveCustomSnooze(input, new Date());
            if (!snoozedUntil) {
              setError(
                mode === "date"
                  ? gt`Choose a valid date and time in the future.`
                  : gt`Enter a positive duration.`,
              );
              return;
            }
            finishCustomSnooze({ snoozedUntil });
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <T>Custom snooze</T>
            </DialogTitle>
            <DialogDescription>
              <T>Choose when this thread returns to Active.</T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-4">
              <ToggleGroup
                aria-label={gt`Schedule type`}
                variant="segmented"
                className="self-start *:min-h-8"
                value={[mode]}
                onValueChange={(next) => {
                  const value = next[0];
                  if (value === "date" || value === "duration") setMode(value);
                  setError(null);
                }}
              >
                <Toggle value="date">
                  <T>Date and time</T>
                </Toggle>
                <Toggle value="duration">
                  <T>Duration</T>
                </Toggle>
              </ToggleGroup>
              <div className="flex gap-0.5">
                {mode === "date"
                  ? Array.from({ length: 7 }, (_, offset) => {
                      const day = new Date(today);
                      day.setDate(today.getDate() + offset);
                      return (
                        <button
                          type="button"
                          key={localSnoozeDate(day)}
                          aria-pressed={localSnoozeDate(day) === localSnoozeDate(date)}
                          aria-label={day.toLocaleDateString(locale, { dateStyle: "full" })}
                          onClick={() => {
                            setDate(day);
                            setError(null);
                          }}
                          className="flex min-w-0 flex-1 flex-col items-center justify-center rounded-lg py-2.5 text-xs font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-pressed:bg-muted"
                        >
                          <span className="max-w-full truncate">
                            {day.toLocaleDateString(locale, { weekday: "short" })}
                          </span>
                          <span>{day.toLocaleDateString(locale, { day: "numeric" })}</span>
                        </button>
                      );
                    })
                  : [15, 30, 60, 180, 480, 1440].map((minutes) => {
                      const hours = minutes >= 60;
                      const value = hours ? minutes / 60 : minutes;
                      return (
                        <button
                          key={minutes}
                          type="button"
                          className="min-w-0 flex-1 truncate rounded-lg py-2 text-xs font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-pressed:bg-muted"
                          aria-pressed={
                            Number(amount) * { minutes: 1, hours: 60, days: 1440 }[unit] === minutes
                          }
                          onClick={() => {
                            unparsedAmounts.current.clear();
                            setAmount(String(value));
                            setUnit(hours ? "hours" : "minutes");
                            setError(null);
                          }}
                        >
                          {value.toLocaleString(locale, {
                            style: "unit",
                            unit: hours ? "hour" : "minute",
                            unitDisplay: "narrow",
                          })}
                        </button>
                      );
                    })}
              </div>
              <div className="flex flex-col gap-4">
                {mode === "date" ? (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex min-w-0 flex-col gap-2">
                      <Label className="sr-only" htmlFor={`${id}-date`}>
                        <T context="calendar date">Date</T>
                      </Label>
                      <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                        <PopoverTrigger
                          render={
                            <Button
                              id={`${id}-date`}
                              variant="outline"
                              className="w-full justify-between"
                            />
                          }
                        >
                          {date.toLocaleDateString(locale, {
                            calendar: "gregory",
                            month: "2-digit",
                            day: "2-digit",
                            year: "numeric",
                          })}
                          <CalendarIcon className="size-4 text-muted-foreground" />
                        </PopoverTrigger>
                        <PopoverPopup align="start" aria-label={gt`Choose snooze date`}>
                          <Calendar
                            mode="single"
                            required
                            selected={date}
                            defaultMonth={date}
                            {...(weekStartsOn === undefined ? {} : { weekStartsOn })}
                            disabled={{ before: today }}
                            onSelect={(selected) => {
                              setDate(selected);
                              setCalendarOpen(false);
                              setError(null);
                            }}
                          />
                        </PopoverPopup>
                      </Popover>
                    </div>
                    <Label className="flex min-w-0 flex-col items-stretch" htmlFor={`${id}-time`}>
                      <span className="sr-only">
                        <T context="time of day">Time</T>
                      </span>
                      <Input
                        nativeInput
                        id={`${id}-time`}
                        className="h-9 sm:h-8"
                        type="time"
                        required
                        value={time}
                        onChange={(event) => {
                          setTime(event.target.value);
                          setError(null);
                        }}
                      />
                    </Label>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <NumberField
                      key={locale ?? "system"}
                      id={`${id}-amount`}
                      min={0}
                      step="any"
                      {...(locale === undefined ? {} : { locale })}
                      value={amount === "" ? null : Number(amount)}
                      onValueChange={(value) => {
                        unparsedAmounts.current.clear();
                        setAmount(value === null ? "" : String(value));
                        setError(null);
                      }}
                    >
                      <Label htmlFor={`${id}-amount`}>
                        <T>Snooze for</T>
                      </Label>
                      <NumberFieldGroup>
                        <NumberFieldDecrement aria-label={gt`Decrease duration`} />
                        <NumberFieldInput
                          ref={amountInputRef}
                          required
                          onChange={(event) =>
                            unparsedAmounts.current.add(event.currentTarget.value)
                          }
                        />
                        <NumberFieldIncrement aria-label={gt`Increase duration`} />
                      </NumberFieldGroup>
                    </NumberField>
                    <Label className="flex min-w-0 flex-col items-stretch" htmlFor={`${id}-unit`}>
                      <T context="unit of time">Unit</T>
                      <Select
                        value={unit}
                        items={{ minutes: gt`Minutes`, hours: gt`Hours`, days: gt`Days` }}
                        onValueChange={(value) => {
                          if (value === "minutes" || value === "hours" || value === "days")
                            setUnit(value);
                          setError(null);
                        }}
                      >
                        <SelectTrigger id={`${id}-unit`} className="min-w-0">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectPopup>
                          <SelectItem value="minutes">
                            <T>Minutes</T>
                          </SelectItem>
                          <SelectItem value="hours">
                            <T>Hours</T>
                          </SelectItem>
                          <SelectItem value="days">
                            <T>Days</T>
                          </SelectItem>
                        </SelectPopup>
                      </Select>
                    </Label>
                  </div>
                )}
              </div>
              {preview ? <ReturnSummary iso={preview} /> : null}
            </div>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
          </DialogPanel>
          <DialogFooter className="flex-row items-center justify-end">
            <Button
              type="button"
              size="xs"
              variant="ghost-muted"
              className="me-auto min-w-0 shrink max-sm:h-auto max-sm:whitespace-normal"
              onClick={() => {
                finishCustomSnooze(null);
                void navigate({
                  to: "/settings/threads",
                  hash: "snooze-options",
                });
              }}
            >
              <T>Edit snooze options</T>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => finishCustomSnooze(null)}
            >
              <T>Cancel</T>
            </Button>
            <Button variant="secondary" size="sm" type="submit">
              <T context="verb">Snooze</T>
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
