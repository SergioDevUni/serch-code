import { Image } from "nitro-ui-renderer";
import horizonPlanetDark from "../../assets/horizon-planet-dark.webp";
import horizonPlanetPortrait from "../../assets/horizon-planet-portrait.webp";
import horizonPlanet from "../../assets/horizon-planet.webp";
import { useScreenSize } from "./embedWidth.ts";

export function HorizonPlanetBackground({ dark }: { readonly dark: boolean }) {
  const { width, height } = useScreenSize();
  if (width <= 0 || height <= 0) return null;

  // The centered crop preserves the original cover scale only while the pane fits its width.
  const usePortrait = width / height <= 2048 / 3200;
  return (
    <Image
      image={dark ? horizonPlanetDark : usePortrait ? horizonPlanetPortrait : horizonPlanet}
      androidEnableHardwareBitmap
      resizeMode="cover"
      layout={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%" }}
      style={{ opacity: dark ? 0.3 : 0.06 * 0.22 }}
    />
  );
}
