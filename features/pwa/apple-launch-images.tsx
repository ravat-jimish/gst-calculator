import { appPath } from "@/lib/app-path";
import launchSizes from "@/lib/apple-launch-sizes.json";

export function AppleLaunchImages() {
  return launchSizes.flatMap(([width, height, ratio]) =>
    ["portrait", "landscape"].map((orientation) => {
      const [imageWidth, imageHeight] =
        orientation === "portrait"
          ? [width * ratio, height * ratio]
          : [height * ratio, width * ratio];
      const name = `${imageWidth}x${imageHeight}`;
      return (
        <link
          key={`${name}-${orientation}`}
          rel="apple-touch-startup-image"
          href={appPath(`/launch/${name}.png`)}
          media={`(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: ${orientation})`}
        />
      );
    }),
  );
}
