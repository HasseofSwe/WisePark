import { useMemo, useState } from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { getOperator, groupByMonth, parkedMinutes } from "../../../packages/core/src/index.ts";
import { duration, useT } from "../i18n";
import type { Ctl } from "../ctl";
import type { HistoryItem } from "../store";
import { costText, dateTime, monthHtml, proofHtml } from "../history";
import { photoSources, sharePdf } from "../history-pdf";
import { deletePhoto } from "../photos";
import { Map } from "../ui/Map";
import { AnswerBox, Btn, C, Card, Chip, LinkBtn, Row, Screen, SumRow, T, TopBar } from "../ui/kit";

type View_ = { kind: "list" } | { kind: "item"; start: number } | { kind: "proof"; start: number };

/** All parkings per month, one parking with its proof, and PDFs to share. */
export function History({ ctl }: { ctl: Ctl }) {
  const { t, lang } = useT();
  const loc = lang === "sv" ? "sv-SE" : "en-GB";
  const months = useMemo(() => groupByMonth(ctl.st.history), [ctl.st.history]);
  const [month, setMonth] = useState<string | null>(null);
  const [view, setView] = useState<View_>({ kind: "list" });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareErr, setShareErr] = useState(false);

  const cur = months.find((m) => m.key === month) ?? months[0] ?? null;
  const monthName = (key: string) => {
    const [y, m] = key.split("-").map(Number);
    const name = new Date(y!, m! - 1, 15).toLocaleDateString(loc, { month: "long", ...(y !== new Date().getFullYear() ? { year: "numeric" } : {}) });
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
  const monthCost = (m: NonNullable<typeof cur>) => {
    if (!m.hasCost) return "–";
    const rough = m.items.some((h) => h.details?.costEstimated);
    return rough ? t("hist.costAbout", { cost: Math.round(m.costSek) }) : t("hist.cost", { cost: m.costSek.toFixed(2) });
  };
  const hm = (ms: number) => new Date(ms).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" });

  async function share(html: string, name: string) {
    setShareErr(false);
    setSharing(true);
    try {
      if (!(await sharePdf(html, name, t("hist.share")))) setShareErr(true);
    } catch {
      setShareErr(true);
    } finally {
      setSharing(false);
    }
  }

  const item = view.kind !== "list" ? ctl.st.history.find((h) => h.start === view.start) ?? null : null;

  function remove(h: HistoryItem) {
    const keep = new Set(ctl.st.signPhotos.map((p) => p.uri));
    for (const p of h.photos ?? []) if (!keep.has(p.uri)) deletePhoto(p.uri);
    const removed = [h.start, ...(ctl.st.historyRemoved ?? [])].slice(0, 200);
    ctl.update({ history: ctl.st.history.filter((x) => x.start !== h.start), historyRemoved: removed });
    setConfirmDelete(false);
    setView({ kind: "list" });
  }

  // ---- proof (what the PDF says) ----
  if (view.kind === "proof" && item) {
    const d = item.details ?? {};
    const op = getOperator(d.operatorId);
    return (
      <Screen top={<TopBar title={t("hist.proofTitle")} onBack={() => setView({ kind: "item", start: item.start })} />}>
        <Text style={[T.mut, { marginBottom: 10 }]}>{t("hist.proofIntro")}</Text>
        <Card>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", borderBottomWidth: 2, borderColor: C.navy, paddingBottom: 6, marginBottom: 6 }}>
            <Text style={{ fontSize: 18, fontWeight: "900", color: C.navy }}><Text style={{ color: C.blue }}>Wise</Text>Park</Text>
            <Text style={T.small}>{t("hist.proofTitle")}</Text>
          </View>
          <SumRow first label={t("hist.place")} value={item.street + (item.zone ? ` · ${item.zone}` : "")} />
          <SumRow label={t("hist.gps")} value={item.lat !== undefined && item.lng !== undefined ? `${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}${d.accuracy ? ` (±${d.accuracy} m)` : ""}` : "–"} />
          <SumRow label={t("hist.car")} value={d.plate ?? "–"} />
          <SumRow label={t("hist.parked")} value={dateTime(lang, item.start)} />
          <SumRow label={t("hist.left")} value={dateTime(lang, item.end)} />
          <SumRow label={t("hist.payApp")} value={op ? t("hist.payOpened", { app: op.name }) : "–"} />
          {d.answer && <SumRow label={t("hist.answer")} value={`${d.answer.label}: ${d.answer.big}`} />}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            {(item.photos ?? []).map((p) => <Image key={p.id} source={{ uri: p.uri }} style={{ width: 90, height: 110, borderRadius: 8, backgroundColor: C.grey }} />)}
          </View>
          <Text style={[T.small, { marginTop: 8 }]}>{t("hist.proofFoot", { id: d.proofId ?? "–", made: dateTime(lang, Date.now()) })}</Text>
        </Card>
        <Btn label={t("hist.share")} variant="yellow" disabled={sharing}
          onPress={async () => share(proofHtml(item, lang, t, await photoSources((item.photos ?? []).map((p) => p.uri))), `WisePark-${d.proofId ?? item.start}`)} />
        {shareErr && <Text style={[T.small, { color: C.red, marginTop: 6 }]}>{t("hist.shareFailed")}</Text>}
        <LinkBtn label={t("hist.back")} onPress={() => setView({ kind: "item", start: item.start })} />
      </Screen>
    );
  }

  // ---- one parking ----
  if (view.kind === "item" && item) {
    const d = item.details ?? {};
    const op = getOperator(d.operatorId);
    const photos = item.photos ?? [];
    return (
      <Screen top={<TopBar title={item.street} onBack={() => { setConfirmDelete(false); setView({ kind: "list" }); }} />}>
        <Card style={{ padding: 0, overflow: "hidden" }}>
          {item.lat !== undefined && item.lng !== undefined && <Map height={140} center={{ lat: item.lat, lng: item.lng }} points={[{ lat: item.lat, lng: item.lng, kind: "car" }]} />}
          <View style={{ padding: 16, paddingTop: 12 }}>
            <Text style={T.mut}>{new Date(item.start).toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long" })}{item.zone ? ` · ${item.zone}` : ""}</Text>
            <SumRow first label={t("hist.parked")} value={hm(item.start)} />
            <SumRow label={t("hist.left")} value={new Date(item.end).toDateString() === new Date(item.start).toDateString() ? hm(item.end) : dateTime(lang, item.end)} />
            <SumRow label={t("hist.duration")} value={duration(lang, parkedMinutes(item))} />
            <SumRow label={t("hist.fee")} value={costText(lang, t, item)} />
            {op && <SumRow label={t("hist.payApp")} value={op.name} />}
            {d.plate && <SumRow label={t("hist.car")} value={d.plate} />}
            {d.costEstimated && <Text style={[T.small, { marginTop: 6 }]}>{t("hist.feeNote")}</Text>}
          </View>
        </Card>
        {d.answer && (
          <Card>
            <Text style={T.h3}>{t("hist.answerThen")}</Text>
            <AnswerBox tone={d.answer.tone} label={d.answer.label} big={d.answer.big} sub={d.answer.sub} />
          </Card>
        )}
        <Card>
          <Text style={T.h3}>{t("hist.proof")}</Text>
          {photos.length === 0 && <Text style={T.mut}>{t("hist.noPhoto")}</Text>}
          {photos.map((p, i) => (
            <Row key={p.id} first={i === 0}>
              <Image source={{ uri: p.uri }} style={{ width: 64, height: 76, borderRadius: 12, backgroundColor: C.grey }} />
              <View style={{ flex: 1 }}>
                <Text style={T.b}>{t("hist.photoN", { n: i + 1 })}</Text>
                <Text style={T.small}>{t("hist.photoMeta", { time: dateTime(lang, p.at) })}</Text>
                {p.lat !== undefined && p.lng !== undefined && <Text style={T.small}>GPS {p.lat.toFixed(5)}, {p.lng.toFixed(5)}</Text>}
              </View>
            </Row>
          ))}
          {photos.length > 0 && <Text style={[T.small, { marginTop: 6 }]}>{t("hist.locked")}</Text>}
          <Btn label={t("hist.showProof")} variant="outline" onPress={() => setView({ kind: "proof", start: item.start })} />
        </Card>
        {confirmDelete ? (
          <Card style={{ borderWidth: 2, borderColor: C.red }}>
            <Text style={T.body}>{t("hist.deleteConfirm")}</Text>
            <Btn label={t("hist.delete")} variant="danger" onPress={() => remove(item)} />
            <Btn label={t("common.cancel")} variant="grey" onPress={() => setConfirmDelete(false)} />
          </Card>
        ) : (
          <LinkBtn label={t("hist.delete")} color={C.red} onPress={() => setConfirmDelete(true)} />
        )}
      </Screen>
    );
  }

  // ---- list per month ----
  return (
    <Screen top={<TopBar title={t("hist.title")} onBack={() => ctl.showTab("active")} />}>
      {!cur ? (
        <Card><Text style={T.mut}>{t("hist.empty")}</Text></Card>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
            {months.map((m) => {
              const on = m.key === cur.key;
              return (
                <Pressable key={m.key} onPress={() => setMonth(m.key)} accessibilityRole="button" accessibilityState={{ selected: on }}
                  style={{ borderRadius: 99, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: on ? C.blueFill : C.grey }}>
                  <Text style={{ fontWeight: "700", fontSize: 14, color: on ? "#fff" : C.navy }}>{monthName(m.key)}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Card style={{ flexDirection: "row" }}>
            {[
              [String(cur.count), t("hist.parkings")],
              [duration(lang, cur.minutes), t("hist.total")],
              [monthCost(cur), t("hist.feeShort")],
            ].map(([big, small]) => (
              <View key={small} style={{ flex: 1, alignItems: "center" }}>
                <Text style={{ fontSize: 17, fontWeight: "900", color: C.navy }}>{big}</Text>
                <Text style={T.small}>{small}</Text>
              </View>
            ))}
          </Card>
          <Card>
            {cur.items.map((h, i) => {
              const d = new Date(h.start);
              return (
                <Row key={h.start} first={i === 0} onPress={() => setView({ kind: "item", start: h.start })}>
                  <View style={{ width: 40, alignItems: "center" }}>
                    <Text style={{ fontSize: 19, fontWeight: "900", color: C.navy }}>{d.getDate()}</Text>
                    <Text style={{ fontSize: 11, fontWeight: "700", color: C.mut, textTransform: "uppercase" }}>{d.toLocaleDateString(loc, { weekday: "short" }).replace(".", "")}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={T.b}>{h.street}</Text>
                    <Text style={T.small}>{hm(h.start)}–{hm(h.end)} · {duration(lang, parkedMinutes(h))}{h.zone ? ` · ${h.zone}` : ""}</Text>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 3 }}>
                    <Text style={{ fontWeight: "800", fontSize: 14, color: C.navy }}>{costText(lang, t, h)}</Text>
                    {!!h.photos?.length && <Chip label={t("hist.photoChip")} tone="yellow" />}
                  </View>
                </Row>
              );
            })}
          </Card>
          <Btn label={t("hist.shareMonth")} variant="grey" disabled={sharing}
            onPress={() => share(monthHtml(t("hist.monthTitle", { month: monthName(cur.key) }), cur.items, lang, t, { count: cur.count, minutes: cur.minutes, cost: monthCost(cur) }), `WisePark-${cur.key}`)} />
          {shareErr && <Text style={[T.small, { color: C.red, marginTop: 6 }]}>{t("hist.shareFailed")}</Text>}
          <Text style={[T.small, { textAlign: "center", marginTop: 8 }]}>{t("hist.monthNote")}</Text>
        </>
      )}
    </Screen>
  );
}
