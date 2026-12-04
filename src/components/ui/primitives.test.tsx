import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import en from "~/messages/en.json";
import {
  Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle,
} from "./card";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "./dialog";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator,
  DropdownMenuShortcut, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "./dropdown-menu";

function Primitives() {
  const [checked, setChecked] = useState(false);
  const [choice, setChoice] = useState("one");
  const [open, setOpen] = useState(false);
  return <>
    <Card size="sm"><CardHeader><CardTitle>Title</CardTitle><CardDescription>Description</CardDescription><CardAction>Action</CardAction></CardHeader><CardContent>Body</CardContent><CardFooter>Footer</CardFooter></Card>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger>Open dialog</DialogTrigger>
      <DialogContent closeLabel="Dismiss"><DialogHeader><DialogTitle>Dialog title</DialogTitle><DialogDescription>Dialog description</DialogDescription></DialogHeader><DialogFooter showCloseButton>Footer</DialogFooter><DialogClose>Done</DialogClose></DialogContent>
    </Dialog>
    <DropdownMenu>
      <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel inset>Options</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuCheckboxItem checked={checked} inset onCheckedChange={setChecked}>Toggle</DropdownMenuCheckboxItem>
          <DropdownMenuRadioGroup value={choice} onValueChange={setChoice}><DropdownMenuRadioItem value="one" inset>One</DropdownMenuRadioItem><DropdownMenuRadioItem value="two">Two</DropdownMenuRadioItem></DropdownMenuRadioGroup>
          <DropdownMenuItem variant="destructive" inset onSelect={vi.fn()}>Delete<DropdownMenuShortcut>⌘D</DropdownMenuShortcut></DropdownMenuItem>
          <DropdownMenuSub><DropdownMenuSubTrigger inset>More</DropdownMenuSubTrigger><DropdownMenuSubContent><DropdownMenuItem>Nested</DropdownMenuItem></DropdownMenuSubContent></DropdownMenuSub>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  </>;
}

describe("shared UI primitives", () => {
  it("renders card slots and exercises dialog and dropdown interactions", async () => {
    const user = userEvent.setup();
    render(<NextIntlClientProvider locale="en" messages={en}><Primitives /></NextIntlClientProvider>);
    expect(screen.getByText("Title").closest('[data-slot="card"]')).toHaveAttribute("data-size", "sm");
    expect(screen.getByText("Body").closest('[data-slot="card-content"]')).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    expect(await screen.findByRole("dialog")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Toggle" }));
    await user.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("menuitemcheckbox", { name: "Toggle" })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("menuitemradio", { name: "Two" }));
    await user.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("menuitemradio", { name: "Two" })).toHaveAttribute("aria-checked", "true");
  });
});
