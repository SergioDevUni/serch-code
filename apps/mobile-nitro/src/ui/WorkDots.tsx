import { workDotPatterns, type WorkDotPattern } from "@t3tools/client-runtime/thread-status-pill";
import { View } from "nitro-ui-renderer";
export function WorkDots({ color, pattern = "run" }: { color: string; pattern?: WorkDotPattern }) {
  return (
    <View layout={{ width: 14, height: 14 }}>
      {Array.from({ length: 9 }, (_, pos) => (
        <View
          key={pos}
          layout={{
            position: "absolute",
            top: Math.floor(pos / 3) * 5,
            left: (pos % 3) * 5,
            width: 3,
            height: 3,
          }}
          style={{
            cornerRadius: 1.5,
            background: color,
            opacity: workDotPatterns[pattern].includes(pos) ? 1 : 0.12,
          }}
        />
      ))}
    </View>
  );
}
