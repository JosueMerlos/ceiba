module Access
  module ApiKeys
    # A new key with the same name and permissions; the old one keeps working while the program is changed over.
    module Rotate
      module_function

      def call(actor:, id:)
        Issue.locked(actor:) do
          active = ApiKey.active.to_a
          old = active.find { it.id == id } or raise ActiveRecord::RecordNotFound, "No se encontró la clave"
          raise Errors::NotRotatable, "Esta clave ya no se puede rotar" unless ApiKey.rotatable_among(active) == old

          issued = Issue.key!(actor:, name: old.name, scopes: old.scopes)
          old.update!(expires_at: Time.current + ApiKey::ROTATION_OVERLAP)
          Audit.record(action: "api_key.rotated", subject: old, after: old.audit_summary, metadata: { replacement_id: issued.key.id }, actor:)
          issued
        end
      end
    end
  end
end
