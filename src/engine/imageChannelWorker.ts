interface ChannelExtractRequest {
  id: number;
  blob: Blob;
}

interface ChannelExtractSuccess {
  id: number;
  channel: Uint8Array;
  width: number;
  height: number;
}

interface ChannelExtractFailure {
  id: number;
}

interface WorkerScopeLike {
  onmessage: ((event: MessageEvent<ChannelExtractRequest>) => void) | null;
  postMessage(
    message: ChannelExtractSuccess | ChannelExtractFailure,
    options?: { transfer: Transferable[] },
  ): void;
}

const workerScope = self as unknown as WorkerScopeLike;

let pendingQueue: Promise<void> = Promise.resolve();

async function extractRedChannel(blob: Blob): Promise<{
  channel: Uint8Array;
  width: number;
  height: number;
}> {
  const bitmap = await createImageBitmap(blob);
  const { width, height } = bitmap;
  let context: OffscreenCanvasRenderingContext2D | null = null;

  try {
    const canvas = new OffscreenCanvas(width, height);
    context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      throw new Error('NO_2D_CTX');
    }
    context.drawImage(bitmap, 0, 0);
  } finally {
    bitmap.close();
  }

  const rgba = context.getImageData(0, 0, width, height).data;
  const channel = new Uint8Array(width * height);
  for (let i = 0; i < channel.length; i += 1) {
    channel[i] = rgba[i * 4];
  }

  return { channel, width, height };
}

workerScope.onmessage = (event: MessageEvent<ChannelExtractRequest>) => {
  const { id, blob } = event.data;

  pendingQueue = pendingQueue
    .then(async () => {
      const { channel, width, height } = await extractRedChannel(blob);
      workerScope.postMessage(
        { id, channel, width, height },
        { transfer: [channel.buffer] },
      );
    })
    .catch(() => {
      workerScope.postMessage({ id });
    });
};
