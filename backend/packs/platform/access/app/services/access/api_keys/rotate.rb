module Access
  module ApiKeys
    # A new key with the same name and permissions; the old one keeps working while the program is changed over. Only the
    # sole active key can be rotated, so that there are never more than two.
    module Rotate
      module_function

      def call(actor:, id:)
        Issue.locked(actor:) do
          active = ApiKey.active.to_a
          old = active.find { it.id == id } or raise ActiveRecord::RecordNotFound, "No se encontró la clave"
          raise Errors::NotRotatable, "Esta clave ya no se puede rotar" unless active.one? && old.expires_at.nil?

          issued = Issue.key!(actor:, name: old.name, scopes: old.scopes)
          old.update!(expires_at: Time.current + ApiKey::ROTATION_OVERLAP)
          Audit.record(action: "api_key.rotated", subject: old, after: old.audit_summary, metadata: { replacement_id: issued.key.id }, actor:)
          issued
        end
      end
    end
  end
end
