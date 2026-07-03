import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnInit } from '@angular/core';
import { CytomorphologyStore, type CytomorphologyParamView } from '../../core/data-access/cytomorphology/cytomorphology.store';
import { I18nStore } from '../../core/i18n/i18n.store';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ConfirmDialogComponent } from '../../shared/ui/confirm-dialog/confirm-dialog.component';

/**
 * Admin-only editor for cytomorphology reference ("etalon") parameters: a name
 * + optional description + one example image each. The AI-analyze cytology
 * agent (§4E) compares a probe's images against every defined parameter via
 * Claude Vision. Users never see this tab. The one form doubles as both the
 * "add" form and the "edit" form (`editingId` non-null while editing).
 */
@Component({
  selector: 'app-cytomorphology-container',
  imports: [ConfirmDialogComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cytomorphology.container.html',
})
export class CytomorphologyContainer implements OnInit {
  protected readonly store = inject(CytomorphologyStore);
  private readonly i18n = inject(I18nStore);

  protected readonly name = signal('');
  protected readonly description = signal('');
  protected readonly file = signal<File | null>(null);
  /** Object URL preview of a newly-chosen (not-yet-saved) file, so the admin can see what they picked. */
  protected readonly previewUrl = signal<string | null>(null);
  /** Non-null while editing a saved parameter (its id); null while adding a new one. */
  protected readonly editingId = signal<string | null>(null);
  /** The saved image shown while editing, until the admin picks a replacement. */
  protected readonly editingCurrentUrl = signal<string | null>(null);
  protected readonly pendingDelete = signal<CytomorphologyParamView | null>(null);

  /** Adding requires a file; editing doesn't (the existing image is kept unless replaced). */
  protected readonly canSubmit = computed(
    () => this.name().trim().length > 0 && (this.editingId() !== null || this.file() !== null) && !this.store.isSaving(),
  );

  protected readonly deleteMessage = computed(() => {
    const p = this.pendingDelete();
    return p ? this.i18n.translate('confirm.cytomorphologyRemove', { name: p.name }) : '';
  });

  ngOnInit(): void {
    void this.store.load();
  }

  protected onNameChange(e: Event): void {
    this.name.set((e.target as HTMLInputElement).value);
  }

  protected onDescriptionChange(e: Event): void {
    this.description.set((e.target as HTMLTextAreaElement).value);
  }

  protected onFileChange(e: Event): void {
    this.setFile((e.target as HTMLInputElement).files?.[0] ?? null);
  }

  protected startEdit(param: CytomorphologyParamView): void {
    this.editingId.set(param.id);
    this.name.set(param.name);
    this.description.set(param.description);
    this.editingCurrentUrl.set(param.url);
    this.setFile(null);
  }

  protected cancelEdit(fileInput: HTMLInputElement): void {
    this.resetForm(fileInput);
  }

  protected async submit(fileInput: HTMLInputElement): Promise<void> {
    const name = this.name().trim();
    const editingId = this.editingId();
    const file = this.file();
    if (!name || (!editingId && !file)) {
      return;
    }
    const description = this.description().trim();
    const ok = editingId
      ? await this.store.update(editingId, { name, description, ...(file ? { image: file } : {}) })
      : await this.store.add(name, description, file!);
    if (ok) {
      this.resetForm(fileInput);
    }
  }

  /** Swap the selected file and its preview object URL, revoking the previous one. */
  private setFile(file: File | null): void {
    const prev = this.previewUrl();
    if (prev) {
      URL.revokeObjectURL(prev);
    }
    this.file.set(file);
    this.previewUrl.set(file ? URL.createObjectURL(file) : null);
  }

  private resetForm(fileInput: HTMLInputElement): void {
    this.name.set('');
    this.description.set('');
    this.editingId.set(null);
    this.editingCurrentUrl.set(null);
    this.setFile(null);
    fileInput.value = '';
  }

  protected askDelete(param: CytomorphologyParamView): void {
    this.pendingDelete.set(param);
  }

  protected async confirmDelete(): Promise<void> {
    const param = this.pendingDelete();
    this.pendingDelete.set(null);
    if (param) {
      await this.store.remove(param.id);
    }
  }
}
