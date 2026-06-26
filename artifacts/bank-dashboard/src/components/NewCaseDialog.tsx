import { useState } from "react";
import { useLocation } from "wouter";
import { useCreateCase, getListCasesQueryKey, getGetMetricsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { PlusCircle, Loader2 } from "lucide-react";

interface FormErrors {
  applicantName?: string;
  nidNumber?: string;
  claimedAddress?: string;
  loanAmount?: string;
}

function validate(values: {
  applicantName: string;
  nidNumber: string;
  claimedAddress: string;
  loanAmount: string;
}): FormErrors {
  const errors: FormErrors = {};
  if (values.applicantName.trim().length < 2)
    errors.applicantName = "Name must be at least 2 characters";
  if (values.nidNumber.trim().length < 10)
    errors.nidNumber = "NID must be at least 10 characters";
  if (values.claimedAddress.trim().length < 10)
    errors.claimedAddress = "Address must be at least 10 characters";
  const amount = Number(values.loanAmount);
  if (!values.loanAmount || isNaN(amount) || amount < 1000)
    errors.loanAmount = "Loan must be at least ৳1,000";
  if (amount > 100_000_000)
    errors.loanAmount = "Exceeds maximum loan amount";
  return errors;
}

interface NewCaseDialogProps {
  trigger?: React.ReactNode;
}

const EMPTY = { applicantName: "", nidNumber: "", claimedAddress: "", loanAmount: "" };

export function NewCaseDialog({ trigger }: NewCaseDialogProps) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<FormErrors>({});
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createCase = useCreateCase();

  function reset() {
    setValues(EMPTY);
    setErrors({});
  }

  function set(field: keyof typeof EMPTY) {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      setValues((v) => ({ ...v, [field]: e.target.value }));
      if (errors[field]) setErrors((er) => ({ ...er, [field]: undefined }));
    };
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate(values);
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    createCase.mutate(
      {
        data: {
          applicantName: values.applicantName.trim(),
          nidNumber: values.nidNumber.trim(),
          claimedAddress: values.claimedAddress.trim(),
          loanAmount: Number(values.loanAmount),
        },
      },
      {
        onSuccess: (newCase) => {
          queryClient.invalidateQueries({ queryKey: getListCasesQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetMetricsQueryKey() });
          toast({
            title: "Case submitted",
            description: `Case #${newCase.id} for ${newCase.applicantName} is queued for AI verification.`,
          });
          setOpen(false);
          reset();
          setLocation(`/cases/${newCase.id}`);
        },
        onError: () => {
          toast({
            title: "Submission failed",
            description: "Could not create the case. Please try again.",
            variant: "destructive",
          });
        },
      }
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) reset();
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button data-testid="button-new-case" className="gap-2">
            <PlusCircle size={16} />
            New Case
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">
            Submit Loan for Verification
          </DialogTitle>
          <p className="text-sm text-muted-foreground mt-1">
            The AI agent swarm will immediately begin cross-checking the
            applicant's address, NID, and financial data.
          </p>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="applicantName">Applicant Full Name</Label>
            <Input
              id="applicantName"
              placeholder="e.g. Rahim Uddin Chowdhury"
              data-testid="input-applicant-name"
              value={values.applicantName}
              onChange={set("applicantName")}
            />
            {errors.applicantName && (
              <p className="text-xs text-destructive">{errors.applicantName}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="nidNumber">NID Number</Label>
            <Input
              id="nidNumber"
              placeholder="e.g. 1234567890123"
              data-testid="input-nid-number"
              className="font-mono"
              value={values.nidNumber}
              onChange={set("nidNumber")}
            />
            {errors.nidNumber && (
              <p className="text-xs text-destructive">{errors.nidNumber}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="claimedAddress">Claimed Address</Label>
            <Input
              id="claimedAddress"
              placeholder="e.g. 42 Mirpur Road, Dhaka-1216"
              data-testid="input-claimed-address"
              value={values.claimedAddress}
              onChange={set("claimedAddress")}
            />
            {errors.claimedAddress && (
              <p className="text-xs text-destructive">{errors.claimedAddress}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="loanAmount">Loan Amount (BDT ৳)</Label>
            <Input
              id="loanAmount"
              type="number"
              placeholder="e.g. 500000"
              data-testid="input-loan-amount"
              min={1000}
              value={values.loanAmount}
              onChange={set("loanAmount")}
            />
            {errors.loanAmount && (
              <p className="text-xs text-destructive">{errors.loanAmount}</p>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              data-testid="button-cancel-case"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={createCase.isPending}
              data-testid="button-submit-case"
              className="gap-2 min-w-[160px]"
            >
              {createCase.isPending ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <PlusCircle size={14} />
                  Submit for Verification
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
