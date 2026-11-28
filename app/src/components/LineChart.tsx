import { useState } from "react";
import { LayoutChangeEvent, Text, View } from "react-native";

type Point = { label: string; value: number };

type Series = { color: string; data: Point[] };

type Props = {
  series: Series[];
  height?: number;
};

export default function LineChart({ series, height = 140 }: Props) {
  const [width, setWidth] = useState(0);

  function onLayout(e: LayoutChangeEvent) {
    setWidth(e.nativeEvent.layout.width);
  }

  const max = series.reduce(
    (m, s) => s.data.reduce((mm, p) => Math.max(mm, p.value), m),
    0,
  );
  const chartH = height - 24;
  const labels = series[0]?.data ?? [];
  const n = labels.length;

  const gridLines = [0, 0.25, 0.5, 0.75, 1];

  return (
    <View>
      <View onLayout={onLayout} style={{ height: chartH }} className="relative">
        {gridLines.map((g) => (
          <View
            key={g}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: g * (chartH - 8) + 4 - 0.5,
              height: 1,
              backgroundColor: "#f1f5f9",
            }}
          />
        ))}

        {series.map((s, si) => {
          const points = s.data.map((p, i) => {
            const x = n <= 1 ? width / 2 : (i / (n - 1)) * width;
            const y =
              max > 0 ? chartH - (p.value / max) * (chartH - 8) - 4 : chartH - 4;
            return { x, y, value: p.value };
          });
          const segs: Array<{
            left: number;
            top: number;
            length: number;
            angle: number;
          }> = [];
          for (let i = 0; i < points.length - 1; i++) {
            const a = points[i];
            const b = points[i + 1];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const length = Math.sqrt(dx * dx + dy * dy);
            const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
            segs.push({ left: a.x, top: a.y, length, angle });
          }
          return (
            <View key={si} style={{ position: "absolute", inset: 0 as never }}>
              {segs.map((seg, i) => (
                <View
                  key={`s-${si}-${i}`}
                  style={{
                    position: "absolute",
                    left: seg.left,
                    top: seg.top - 1,
                    width: seg.length,
                    height: 2,
                    backgroundColor: s.color,
                    transform: [{ rotate: `${seg.angle}deg` }],
                    transformOrigin: "left center" as unknown as string,
                  }}
                />
              ))}
              {points.map((p, i) => (
                <View
                  key={`p-${si}-${i}`}
                  style={{
                    position: "absolute",
                    left: p.x - 3,
                    top: p.y - 3,
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: s.color,
                    borderWidth: 1.5,
                    borderColor: "#ffffff",
                  }}
                />
              ))}
            </View>
          );
        })}

        {max === 0 ? (
          <View
            style={{ position: "absolute", left: 0, right: 0, top: chartH / 2 - 10 }}
            className="items-center"
          >
            <Text className="text-[10px] text-slate-400">No data in range.</Text>
          </View>
        ) : null}
        <View
          style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 1 }}
          className="bg-slate-200"
        />
        <View
          style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 1 }}
          className="bg-slate-200"
        />
      </View>
      <View className="mt-1 flex-row justify-between">
        <Text className="text-[9px] text-slate-400">
          {labels[0]?.label ?? ""}
        </Text>
        {labels.length > 2 ? (
          <Text className="text-[9px] text-slate-400">
            {labels[Math.floor(labels.length / 2)]?.label ?? ""}
          </Text>
        ) : null}
        <Text className="text-[9px] text-slate-400">
          {labels[labels.length - 1]?.label ?? ""}
        </Text>
      </View>
    </View>
  );
}
