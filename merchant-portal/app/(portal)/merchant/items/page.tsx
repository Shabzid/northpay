'use client';

import { Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { Empty, ErrorNote, Loading, PageHeader } from '@/components/ui/states';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { merchantApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useLoad, usePortal } from '@/lib/portal';
import type { CatalogItem, CatalogItemInput } from '@/lib/types';

/** Same tile palette as the Android Library grid. */
const SWATCHES = ['#DCE9FF', '#DDF3E4', '#FFE9D6', '#FFDCE0', '#EDE3FF', '#FFF4C7', '#D9F2F2', '#EBEBEB'];

export default function ItemsPage() {
  const { t, money, lang, toast } = usePortal();
  const items = useLoad(() => merchantApi.items(), []);
  const [editing, setEditing] = useState<CatalogItem | 'new' | null>(null);
  const [q, setQ] = useState('');
  const rows = (items.data ?? []).filter((i) => !q || `${i.nameEn} ${i.nameBn ?? ''} ${i.category ?? ''}`.toLowerCase().includes(q.toLowerCase()));

  const remove = async (i: CatalogItem) => {
    try {
      await merchantApi.deleteItem(i.id);
      toast(`${i.nameEn} removed`);
      items.reload();
    } catch (e) {
      toast((e as Error).message, 'danger');
    }
  };

  return (
    <>
      <PageHeader
        title={t('nav.items')}
        subtitle="Your item library. Changes sync to the Library tab on every paired phone."
        actions={
          <Button variant="primary" onClick={() => setEditing('new')}>
            <Plus size={14} /> Add item
          </Button>
        }
      />
      {items.error && <ErrorNote onRetry={items.reload}>{items.error}</ErrorNote>}
      <Card>
        <div className="border-b border-line p-4">
          <Input aria-label="Filter items" className="h-8 max-w-xs" placeholder="Filter by name or category" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {!items.data ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty>No items yet.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Item</Th>
                <Th>Category</Th>
                <Th align="right">Price</Th>
                <Th align="right">VAT</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <Tr key={i.id}>
                  <Td>
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-md text-xs font-semibold text-ink/70" style={{ background: i.tileColorHex ?? SWATCHES[7] }}>
                        {i.nameEn
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((w) => w[0])
                          .join('')
                          .toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-1 font-medium">
                          {lang === 'bn' && i.nameBn ? i.nameBn : i.nameEn}
                          {i.isFavorite && <Star size={12} className="fill-warning text-warning" aria-label="Favourite" />}
                        </div>
                        <div className="text-xs text-ink-muted">{lang === 'bn' ? i.nameEn : i.nameBn}</div>
                      </div>
                    </div>
                  </Td>
                  <Td className="text-ink-muted">{i.category ?? '—'}</Td>
                  <Td align="right" className="font-medium">{money(i.pricePaisa)}</Td>
                  <Td align="right" className="text-ink-muted">{i.vatBps ? `${i.vatBps / 100}%` : '—'}</Td>
                  <Td align="right">
                    <div className="flex justify-end gap-1">
                      <Button size="icon" variant="ghost" aria-label={`Edit ${i.nameEn}`} onClick={() => setEditing(i)}>
                        <Pencil size={14} />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label={`Delete ${i.nameEn}`} onClick={() => remove(i)}>
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {editing && (
        <ItemDialog
          item={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(i) => {
            toast(`${i.nameEn} saved`);
            setEditing(null);
            items.reload();
          }}
        />
      )}
    </>
  );
}

function ItemDialog({ item, onClose, onSaved }: { item: CatalogItem | null; onClose: () => void; onSaved: (i: CatalogItem) => void }) {
  const [form, setForm] = useState({
    nameEn: item?.nameEn ?? '',
    nameBn: item?.nameBn ?? '',
    price: item ? (item.pricePaisa / 100).toFixed(2) : '',
    category: item?.category ?? '',
    vat: item ? String(item.vatBps / 100) : '0',
    color: item?.tileColorHex ?? SWATCHES[0],
    fav: item?.isFavorite ?? false,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const price = Math.round(Number(form.price) * 100);
  const valid = form.nameEn.trim().length > 0 && Number.isFinite(price) && price > 0;
  const set = (k: keyof typeof form) => (v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    setBusy(true);
    setError(null);
    const input: CatalogItemInput = {
      nameEn: form.nameEn.trim(),
      nameBn: form.nameBn.trim() || null,
      pricePaisa: price,
      category: form.category.trim() || null,
      vatBps: Math.round(Number(form.vat) * 100) || 0,
      tileColorHex: form.color,
      isFavorite: form.fav,
      active: true,
    };
    try {
      onSaved(await merchantApi.saveItem(input, item?.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={item ? 'Edit item' : 'Add item'}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!valid || busy} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name (English)">
            <Input value={form.nameEn} onChange={(e) => set('nameEn')(e.target.value)} maxLength={80} />
          </Field>
          <Field label="নাম (বাংলা)">
            <Input value={form.nameBn} onChange={(e) => set('nameBn')(e.target.value)} maxLength={80} lang="bn" />
          </Field>
          <Field label="Price (৳)">
            <Input inputMode="decimal" value={form.price} onChange={(e) => set('price')(e.target.value)} placeholder="0.00" />
          </Field>
          <Field label="Category">
            <Input value={form.category} onChange={(e) => set('category')(e.target.value)} maxLength={40} />
          </Field>
          <Field label="VAT on item">
            <Select value={form.vat} onChange={(e) => set('vat')(e.target.value)}>
              <option value="0">None / included</option>
              <option value="5">5%</option>
              <option value="7.5">7.5%</option>
              <option value="10">10%</option>
              <option value="15">15% (standard)</option>
            </Select>
          </Field>
          <Field label="Favourite">
            <label className="flex h-9 items-center gap-2 text-sm">
              <input type="checkbox" checked={form.fav} onChange={(e) => set('fav')(e.target.checked)} /> Show first on the phone
            </label>
          </Field>
        </div>
        <Field label="Tile colour">
          <div className="flex gap-2">
            {SWATCHES.map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={form.color === c} onClick={() => set('color')(c)} className={cn('h-8 w-8 rounded-md border', form.color === c ? 'border-ink ring-2 ring-ink/20' : 'border-line')} style={{ background: c }} />
            ))}
          </div>
        </Field>
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
