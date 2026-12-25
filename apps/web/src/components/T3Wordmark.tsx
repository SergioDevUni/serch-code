import type { SVGProps } from "react";
import mark from "../../../../assets/serch/mark.svg?url";

export function T3Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <image href={mark} width="64" height="64" />
    </svg>
  );
}
