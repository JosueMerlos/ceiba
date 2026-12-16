module Access
  module Principal
    # End customer with a signed link: it reaches ONE appointment and nothing else. It holds no permission of the matrix
    # (it denies every one): the link's own scope is checked by the use case that resolved it. Its id is the link's, so
    # audit and idempotency get a scope of their own instead of the shared anonymous one.
    class PublicToken
      include Principal

      attr_reader :id, :appointment_id

      def initialize(id:, appointment_id:)
        @id = id
        @appointment_id = appointment_id
      end

      def kind = :public_token

      def can?(permission_key, _scope)
        Principal.ensure_registered!(permission_key)
        false
      end
    end
  end
end
