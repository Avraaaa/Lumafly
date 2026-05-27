"use client";

import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

type QuantityControlProps = {
  quantity: number;
  max?: number | null;
  onChange: (quantity: number) => void;
};

export function QuantityControl({ quantity, max, onChange }: QuantityControlProps) {
  const canIncrease = typeof max === "number" ? quantity < max : true;

  return (
    <div className="inline-flex h-9 items-center rounded-md border border-border">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8 rounded-r-none"
        onClick={() => onChange(quantity - 1)}
        aria-label="Decrease quantity"
      >
        <Minus className="h-4 w-4" />
      </Button>
      <span className="w-10 text-center text-sm font-medium">{quantity}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8 rounded-l-none"
        onClick={() => onChange(quantity + 1)}
        disabled={!canIncrease}
        aria-label="Increase quantity"
      >
        <Plus className="h-4 w-4" />
      </Button>
    </div>
  );
}

