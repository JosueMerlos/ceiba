module Access
  module Invitations
    # Finds the invitation a link points to, inside its organization's context, and yields it only while it can still be
    # used. Whatever does not exist (token, organization, rotated secret) answers the same NotFound.
    #
    # With `lock:` the organization and then the row are locked, after the digest was found: a made-up link never takes a
    # lock.
    module OpenInvitation
      TOKEN = /\A(\h{8}-\h{4}-\h{4}-\h{4}-\h{12})\.([\w-]+)\z/

      module_function

      def call(token, lock:)
        organization_id, secret = TOKEN.match(token.to_s)&.captures
        not_found! unless organization_id
        organization = find_organization(organization_id)

        Tenancy.with_context(organization:) do
          invitation = find(Invitation.digest(secret), lock:)
          ensure_usable!(invitation, organization)
          yield invitation, organization
        end
      end

      def find(digest, lock:)
        invitation = Invitation.find_by(token_digest: digest) || not_found!
        return invitation unless lock

        Tenancy::LockOrganization.call(invitation.organization_id)
        invitation.lock!
        invitation.token_digest == digest ? invitation : not_found!
      end

      # An invitation also lapses when its sender could no longer send it. An operator's is not rechecked.
      def ensure_usable!(invitation, organization)
        raise Errors::Accepted, "La invitación ya fue aceptada" if invitation.accepted_at
        raise Errors::Revoked, "La invitación fue revocada" if invitation.revoked_at || !inviter_still_entitled?(invitation)
        raise Errors::Expired, "La invitación venció" if invitation.status == "expired"
        raise OrganizationSuspended, "La organización está suspendida" if organization.reload.suspended?
      end

      def inviter_still_entitled?(invitation)
        Inviter.new(actor_type: invitation.invited_by_type, id: invitation.invited_by_id)
          .may_give?(invitation.role_key, company_id: invitation.company_id, branch_id: invitation.branch_id)
      end

      def find_organization(id)
        Tenancy::Directory.organization!(id)
      rescue ActiveRecord::RecordNotFound
        not_found!
      end

      def not_found! = raise(Errors::NotFound, "No se encontró la invitación")
      private_class_method :find, :ensure_usable!, :inviter_still_entitled?, :find_organization, :not_found!
    end
  end
end
