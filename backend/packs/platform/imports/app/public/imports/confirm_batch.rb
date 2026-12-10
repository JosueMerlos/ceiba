module Imports
  # Confirms a previewed batch: records the duplicate mode, queues it and publishes the request for its first chunk in the
  # same transaction (the outbox delivers it after the commit). One batch per kind runs at a time in a company; the
  # partial unique index on running batches is what guarantees it under concurrency.
  #
  # `consent_declared`: the confirmer declares holding the evidence of the file's consent. It only applies to a batch that
  # warned it brings consent; on any other it is ignored, so nothing is ever recorded as declared without consent cells.
  module ConfirmBatch
    module_function

    def call(batch:, duplicate_mode:, confirmed_by_id:, consent_declared: false)
      batch.lock!
      raise NotConfirmable unless batch.confirmable?

      allowed = batch.importer.duplicate_modes
      raise DuplicateModeNotAllowed.new(allowed:) unless allowed.include?(duplicate_mode)
      raise NothingToImport if batch.ready_count.zero?

      declared_at = Time.current if consent_declared && batch.warnings.include?(Importer::CONSENT_WARNING)
      queue(batch, duplicate_mode, confirmed_by_id, declared_at)
      ProcessChunk.request(batch)
      Audit.record(action: "import.confirmed", subject: batch,
                   metadata: { kind: batch.kind, duplicate_mode:, ready_count: batch.ready_count, consent_declared: declared_at.present? })
      batch
    end

    def queue(batch, duplicate_mode, confirmed_by_id, consent_declared_at)
      ApplicationRecord.transaction(requires_new: true) do
        batch.update!(status: "queued", duplicate_mode:, confirmed_at: Time.current, confirmed_by_id:, consent_declared_at:)
      end
    rescue ActiveRecord::RecordNotUnique
      batch.restore_attributes
      raise AlreadyRunning
    end
  end
end
