// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildLocationEntries } from "@oohrena/shared";
import {
  CascadingCityPicker,
  LocalityField,
  MasterCitiesField,
} from "@/components/app/LocationFields";

describe("places come from the location master", () => {
  let host: HTMLDivElement;
  let root: Root;
  let qc: QueryClient;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    qc.setQueryData(["geo", "locations"], {
      states: [],
      entries: buildLocationEntries([
        {
          locationId: "LOC-000001",
          stateCode: "UP",
          district: "Jalaun",
          city: "Orai",
          area: "Station Road",
          active: true,
        },
      ]),
    });
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const render = (ui: React.ReactElement) =>
    act(() => root.render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>));
  const pick = (id: string) => host.querySelector(`#${id}`) as HTMLSelectElement;
  const names = (id: string) => [...pick(id).options].map((o) => o.text);
  const choose = (id: string, value: string) =>
    act(() => {
      const el = pick(id);
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, value);
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });

  function Picker(props: { city?: string; state?: string; pin?: string }) {
    const [at, setAt] = useState({ city: props.city ?? "", stateCode: "" });
    return (
      <>
        <CascadingCityPicker
          idPrefix="t"
          city={at.city}
          state={at.stateCode || props.state}
          pin={props.pin}
          onChange={setAt}
        />
        <output>{`${at.city}/${at.stateCode}`}</output>
      </>
    );
  }
  const out = () => host.querySelector("output")!.textContent;

  it("state → district → city, with no way to type another one", () => {
    render(<Picker />);
    expect(pick("t-city").disabled).toBe(true);
    choose("t-state", "UP");
    expect(names("t-district")).toContain("Jalaun");
    choose("t-district", "Jalaun");
    expect(names("t-city")).toContain("Orai");
    choose("t-city", "Orai");
    expect(out()).toBe("Orai/UP");
    expect(host.querySelectorAll("input")).toHaveLength(0);
    expect([...names("t-district"), ...names("t-city")].join()).not.toMatch(/other/i);
  });

  it("a city chosen straight from the state's list brings its district", () => {
    render(<Picker />);
    choose("t-state", "MP");
    choose("t-city", "Gwalior");
    expect([pick("t-district").value, pick("t-city").value]).toEqual(["Gwalior", "Gwalior"]);
  });

  it("a saved city opens with its own state: the saved one, or the one its PIN points to", () => {
    render(<Picker key="1" city="Hamirpur" state="Himachal Pradesh" />);
    expect([pick("t-state").value, pick("t-city").value]).toEqual(["HP", "Hamirpur"]);
    render(<Picker key="2" city="Hamirpur" pin="210301" />);
    expect(pick("t-state").value).toBe("UP");
    // Typed before the master: stays visible until somebody changes it.
    render(<Picker key="3" city="Chhota Gaon" />);
    expect(pick("t-city").value).toBe("Chhota Gaon");
  });

  it("several cities are added from the list and removed one by one", () => {
    function Many() {
      const [v, setV] = useState<string[]>(["Gwalior"]);
      return (
        <>
          <MasterCitiesField id="m" label="Cities" value={v} state="MP" onChange={setV} />
          <output>{v.join()}</output>
        </>
      );
    }
    render(<Many />);
    expect(names("m-city")).not.toContain("Gwalior");
    choose("m-city", "Bhopal");
    choose("m-state", "UP");
    choose("m-city", "Orai");
    expect(out()).toBe("Gwalior,Bhopal,Orai");
    act(() => (host.querySelector('[aria-label="Remove Bhopal"]') as HTMLButtonElement).click());
    expect(out()).toBe("Gwalior,Orai");
  });

  it("locality offers the areas an Admin listed for that city", () => {
    render(<LocalityField id="loc" city="orai" value="" onChange={() => undefined} />);
    expect(
      [...host.querySelectorAll("datalist option")].map((o) => o.getAttribute("value")),
    ).toEqual(["Station Road"]);
    render(<LocalityField id="loc" city="Bhopal" value="" onChange={() => undefined} />);
    expect(host.querySelector("datalist")).toBeNull();
  });
});
