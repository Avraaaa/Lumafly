"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { importProducts } from "@/lib/api/client";
import { toast } from "sonner";

interface ImportResult {
  rows_total: number;
  rows_inserted: number;
  rows_rejected: number;
  errors: Record<string, string[]>;
}

export function ImportDialog({ onSuccess }: { onSuccess: () => void }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleClose() {
    setOpen(false);
    setFile(null);
    setResult(null);
    setLoading(false);
  }

  async function handleImport() {
    if (!file) return;
    setLoading(true);
    try {
      const data: ImportResult = await importProducts(file);
      setResult(data);
      if (data.rows_inserted > 0) {
        toast.success(`Imported ${data.rows_inserted} product${data.rows_inserted !== 1 ? "s" : ""}`);
        onSuccess();
      }
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Import failed");
    } finally {
      setLoading(false);
    }
  }

  const errorEntries = result ? Object.entries(result.errors) : [];

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); else setOpen(true); }}>
      <DialogTrigger render={<Button variant="outline" />}>
        <Upload className="mr-2 h-4 w-4" />
        Import CSV
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Import Products</DialogTitle>
        </DialogHeader>

        {!result ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Upload a CSV or Excel file. Required columns: <code className="font-mono text-xs bg-muted px-1 rounded">name</code>, <code className="font-mono text-xs bg-muted px-1 rounded">price</code>. Optional: <code className="font-mono text-xs bg-muted px-1 rounded">sku</code>, <code className="font-mono text-xs bg-muted px-1 rounded">stock_qty</code>, <code className="font-mono text-xs bg-muted px-1 rounded">description</code>, <code className="font-mono text-xs bg-muted px-1 rounded">category</code>, <code className="font-mono text-xs bg-muted px-1 rounded">tags</code> (comma-separated).
            </p>
            <div className="space-y-2">
              <Label htmlFor="import-file">File</Label>
              <input
                id="import-file"
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="w-full text-sm cursor-pointer file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:text-sm file:font-medium file:bg-primary file:text-primary-foreground hover:file:bg-primary/90"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" type="button" onClick={handleClose}>Cancel</Button>
              <Button type="button" onClick={handleImport} disabled={!file || loading}>
                {loading ? "Importing..." : "Import"}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm">
              Imported <strong>{result.rows_inserted}</strong> of <strong>{result.rows_total}</strong> row{result.rows_total !== 1 ? "s" : ""}.
              {result.rows_rejected > 0 && (
                <span className="text-destructive"> {result.rows_rejected} rejected.</span>
              )}
            </p>

            {errorEntries.length > 0 && (
              <div className="max-h-48 overflow-y-auto rounded-md border text-xs">
                <table className="w-full">
                  <thead className="bg-muted sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Row</th>
                      <th className="px-3 py-2 text-left font-medium">Errors</th>
                    </tr>
                  </thead>
                  <tbody>
                    {errorEntries.map(([row, msgs]) => (
                      <tr key={row} className="border-t">
                        <td className="px-3 py-1.5 align-top tabular-nums">{row}</td>
                        <td className="px-3 py-1.5">{msgs.join("; ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <DialogFooter>
              <Button type="button" onClick={handleClose}>Done</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
