import { useEffect, useId, useRef, useState } from "react";

import { request } from "@/api/request";
import { upload } from "@/api/upload";
import {
  Badge,
  Button,
  ChevronDownIcon,
  CloseIcon,
  Field,
  FieldError,
  FieldHint,
  FieldLabel,
  Icon,
  PlusIcon,
} from "@/components";

import { canAddPhotos, movePhotoIds } from "./listingPhotos";

export type ListingPhoto = {
  id: number;
  url: string;
  position: number;
};

type GalleryResponse = {
  images: ListingPhoto[];
  urls: string[];
};

const send = <T,>(url: string, options: { method?: string; body?: unknown }) =>
  new Promise<{ ok: true; data: T } | { ok: false; error: Error }>((resolve) => {
    request<T>(url, options).then(resolve);
  });

export const ListingPhotoGallery = ({
  itemId,
  disabled = false,
}: {
  itemId: number;
  disabled?: boolean;
}) => {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<ListingPhoto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const locked = disabled || pending;

  useEffect(() => {
    return request<GalleryResponse>(`/items/${itemId}/images`).then((result) => {
      if (result.ok) setPhotos(result.data.images);
      else setError("Could not load photos.");
    });
  }, [itemId]);

  const applyGallery = (gallery: GalleryResponse) => {
    setPhotos(gallery.images);
    setError(null);
  };

  const addFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || disabled) return;
    setPending(true);
    setError(null);
    try {
      let gallery: GalleryResponse | null = null;
      for (const file of Array.from(files)) {
        if (!canAddPhotos(gallery?.images.length ?? photos.length)) {
          setError("An item can have at most 8 photos.");
          break;
        }
        const body = new FormData();
        body.set("file", file);
        const uploaded = await upload<GalleryResponse>(`/items/${itemId}/images`, body);
        if (!uploaded.ok) {
          setError(uploaded.error.message);
          break;
        }
        gallery = uploaded.data;
      }
      if (gallery) applyGallery(gallery);
    } finally {
      setPending(false);
    }
  };

  const move = async (index: number, direction: -1 | 1) => {
    const ids = movePhotoIds(photos.map((photo) => photo.id), index, direction);
    if (ids.join(",") === photos.map((photo) => photo.id).join(",")) return;
    setPending(true);
    const result = await send<GalleryResponse>(`/items/${itemId}/images/order`, {
      method: "PUT",
      body: { ids },
    });
    setPending(false);
    if (!result.ok) {
      setError("Could not reorder photos.");
      return;
    }
    applyGallery(result.data);
  };

  const remove = async (photoId: number) => {
    setPending(true);
    const result = await send<GalleryResponse>(`/items/${itemId}/images/${photoId}`, { method: "DELETE" });
    setPending(false);
    if (!result.ok) {
      setError("Could not remove that photo.");
      return;
    }
    applyGallery(result.data);
  };

  return (
    <Field className="gap-2">
      <FieldLabel htmlFor={inputId}>Photos</FieldLabel>
      <FieldHint>JPEG, PNG, or WebP. Up to 8 photos. The first photo is the cover.</FieldHint>
      <input
        ref={inputRef}
        id={inputId}
        className="sr-only"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        disabled={locked || !canAddPhotos(photos.length)}
        onChange={(event) => {
          void addFiles(event.target.files);
          event.target.value = "";
        }}
      />
      <div>
        <Button
          type="button"
          variant="outline"
          disabled={locked || !canAddPhotos(photos.length)}
          onClick={() => inputRef.current?.click()}
        >
          <Icon size="sm">
            <PlusIcon />
          </Icon>
          Add photos
        </Button>
      </div>
      {photos.length > 0 ? (
        <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-4 lg:grid-cols-6">
          {photos.map((photo, index) => (
            <li key={photo.id} className="min-w-0 overflow-hidden rounded-md border border-border bg-surface">
              <div className="relative aspect-square bg-neutral-100 dark:bg-neutral-800">
                <img src={photo.url} alt="" className="size-full object-cover" />
                {index === 0 ? (
                  <Badge className="absolute top-1.5 left-1.5" variant="brand">
                    Cover
                  </Badge>
                ) : null}
              </div>
              <div className="flex items-center justify-between gap-1 p-1">
                <div className="flex items-center">
                  <Button
                    type="button"
                    variant="ghost"
                    className="size-8 px-0"
                    aria-label="Move earlier"
                    disabled={locked || index === 0}
                    onClick={() => void move(index, -1)}
                  >
                    <Icon size="sm" className="rotate-90">
                      <ChevronDownIcon />
                    </Icon>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="size-8 px-0"
                    aria-label="Move later"
                    disabled={locked || index === photos.length - 1}
                    onClick={() => void move(index, 1)}
                  >
                    <Icon size="sm" className="-rotate-90">
                      <ChevronDownIcon />
                    </Icon>
                  </Button>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  className="size-8 px-0"
                  aria-label="Remove photo"
                  disabled={locked}
                  onClick={() => void remove(photo.id)}
                >
                  <Icon size="sm">
                    <CloseIcon />
                  </Icon>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
};
