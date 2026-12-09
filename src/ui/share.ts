/**
 * Сохранение файла на iPhone. Если Safari умеет делиться файлами (iOS 15+), открывается системное меню
 * «Поделиться»: там можно выбрать «Сохранить в Файлы» (в том числе в iCloud Drive, если он включён на устройстве),
 * AirDrop или почту. Иначе файл скачивается обычным способом.
 */
export async function saveJsonFile(filename: string, data: unknown): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const text = JSON.stringify(data, null, 2);
  const file = new File([text], filename, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: filename });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

/** Пора ли напомнить о резервной копии: есть прогресс и последней копии нет или ей больше 7 дней. */
export function backupReminderDue(lastExportAt: string | undefined, hasProgress: boolean, now: Date = new Date()): boolean {
  if (!hasProgress) return false;
  if (!lastExportAt) return true;
  return now.getTime() - new Date(lastExportAt).getTime() > 7 * 86_400_000;
}
