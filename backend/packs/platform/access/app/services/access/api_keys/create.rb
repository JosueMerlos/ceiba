module Access
  module ApiKeys
    module Create
      module_function

      def call(actor:, name:, scopes:)
        Issue.locked(actor:) do
          if ApiKey.active.count >= ApiKey::MAX_ACTIVE
            raise Errors::LimitReached, "Ya tiene #{ApiKey::MAX_ACTIVE} claves activas"
          end

          issued = Issue.key!(actor:, name:, scopes:)
          Audit.record(action: "api_key.created", subject: issued.key, after: issued.key.audit_summary, actor:)
          issued
        end
      end
    end
  end
end
